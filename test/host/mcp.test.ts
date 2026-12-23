// A session's MCP servers as the page sees them: connected with their tools, failed with the reason, switched off,
// and pi's acts on them.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { writeMcpServer } from "../../src/host/mcp-config.ts";
import type { McpServerInfo } from "../../src/protocol/session.ts";
import { startHost, type TestHost } from "./harness.ts";

const SERVER = fileURLToPath(new URL("./mcp-server.ts", import.meta.url));

/** The server `name` once `settled` holds of it. */
async function server(
	host: TestHost,
	name: string,
	settled: (server: McpServerInfo) => boolean,
): Promise<McpServerInfo> {
	const find = (servers: McpServerInfo[] = []) => servers.find((each) => each.name === name && settled(each));
	const now = find((await host.request("session.snapshot", {})).state.mcp.servers);
	if (now) return now;
	const event = await host.until((each) => each.type === "state" && find(each.patch.mcp?.servers) !== undefined);
	return find(event.type === "state" ? event.patch.mcp?.servers : undefined) as McpServerInfo;
}

test("a session's MCP servers show their state and tools, reconnect, and follow mcp.json after a reload", async () => {
	const host = await startHost({
		prepare: ({ agentDir }) => {
			const mcpServers = {
				notes: {
					command: process.execPath,
					args: [SERVER],
					exposure: "direct",
					toolExposure: { list_notes: "hidden" },
				},
				broken: { command: process.execPath, args: ["-e", "console.error('no such database'); process.exit(3)"] },
				off: { command: "nothing", enabled: false },
			};
			writeFileSync(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers }, null, 2));
		},
	});
	try {
		const notes = await server(host, "notes", ({ state }) => state === "connected");
		assert.deepEqual(notes.tools, [
			{ name: "add_note", description: "Add a note.", exposure: "direct" },
			{ name: "list_notes", description: "List the notes.", exposure: "hidden" },
		]);
		assert.equal(notes.file, join(host.agentDir, "mcp.json"));
		assert.deepEqual([notes.scope, notes.transport, notes.exposure, notes.oauth], ["user", "stdio", "direct", false]);

		const broken = await server(host, "broken", ({ state }) => state === "failed");
		assert.match(broken.error ?? "", /no such database/);
		assert.equal((await server(host, "off", () => true)).state, "disabled");

		await host.request("session.mcpAct", { server: "notes", act: "reconnect" });
		assert.equal((await server(host, "notes", ({ state }) => state === "connected")).tools.length, 2);
		await assert.rejects(host.request("session.mcpAct", { server: "broken", act: "reconnect" }), /no such database/);
		await assert.rejects(host.request("session.mcpAct", { server: "notes", act: "signIn" }), /uses OAuth/);

		// Switched off in the file as pi's `/mcp` and Settings write it; told of the change, the session follows.
		writeMcpServer(host.agentDir, host.cwd, false, "notes", { enabled: false }, false);
		assert.equal(JSON.parse(readFileSync(join(host.agentDir, "mcp.json"), "utf8")).mcpServers.notes.enabled, false);
		host.changed("mcp");
		assert.equal((await server(host, "notes", ({ state }) => state === "disabled")).tools.length, 0);
	} finally {
		await host.stop();
	}
});

test("a server that wants a sign-in says so, and a sign-in that can't begin fails with the reason", async () => {
	// Answers every request with 401 and names no authorization server: a sign-in has nowhere to start.
	const locked = createServer((_request, response) => {
		response.writeHead(401, { "www-authenticate": "Bearer" }).end();
	});
	await new Promise<void>((resolve) => locked.listen(0, "127.0.0.1", resolve));
	const url = `http://127.0.0.1:${(locked.address() as AddressInfo).port}/mcp`;
	const host = await startHost({
		prepare: ({ agentDir }) =>
			writeFileSync(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers: { locked: { url } } })),
	});
	try {
		const waiting = await server(host, "locked", ({ state }) => state === "needs-auth");
		assert.deepEqual(
			[waiting.oauth, waiting.transport, waiting.target, waiting.signIn],
			[true, "http", url, undefined],
		);
		await assert.rejects(host.request("session.mcpAct", { server: "locked", act: "signIn" }), /Sign-in failed/);
		// Over, it leaves nothing going on: the page is told so a moment later.
		await server(host, "locked", ({ signIn }) => signIn === undefined);
	} finally {
		await host.stop();
		locked.close();
	}
});
