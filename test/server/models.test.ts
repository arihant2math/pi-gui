// The models pi starts a session with, sign-ins and MCP servers through the server, over a provider of the test's own.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Client, type Harness, start } from "./harness.ts";

let server: Harness;
let page: Client;
const settings = () => JSON.parse(readFileSync(join(server.agentDir, "settings.json"), "utf8"));

before(async () => {
	server = await start((agentDir) => {
		const model = (id: string) => ({
			id,
			name: id.toUpperCase(),
			reasoning: true,
			input: ["text"],
			contextWindow: 1000,
			maxTokens: 100,
		});
		// At an address nothing listens on: a sign-in to it reaches nobody.
		const local = { name: "Local", baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", apiKey: "NO_KEY" };
		writeFileSync(
			join(agentDir, "models.json"),
			JSON.stringify({ providers: { local: { ...local, models: [model("m1"), model("m2")] } } }),
		);
		writeFileSync(
			join(agentDir, "settings.json"),
			JSON.stringify({ enabledModels: ["local/m1:high", "gone/model"] }),
		);
		const mcpServers = { notes: { command: "notes-server" }, docs: { url: "https://example.invalid/mcp" } };
		writeFileSync(join(agentDir, "mcp.json"), JSON.stringify({ mcpServers }));
	});
	page = await server.connect();
});
after(() => server.close());

test("the model defaults are read as pi resolves them, and a saved default joins the list of cycled models", async () => {
	const defaults = await page.call("global.modelDefaults", null);
	assert.deepEqual(defaults.enabled, [{ provider: "local", id: "m1", thinkingLevel: "high" }]);
	assert.deepEqual(defaults.unmatched, ["gone/model"]);
	assert.equal(defaults.model, undefined);
	assert.equal(defaults.error, undefined);
	assert.equal(defaults.modelsFile, join(server.agentDir, "models.json"));

	await page.call("global.setDefaultModel", { provider: "local", id: "m2" });
	assert.deepEqual((await page.pushed("global.changed")).data, { what: "settings" });
	assert.deepEqual(settings().enabledModels, ["local/m1:high", "gone/model", "local/m2"]);
	assert.deepEqual((await page.call("global.modelDefaults", null)).model, { provider: "local", id: "m2" });
	await assert.rejects(page.call("global.setDefaultModel", { provider: "local", id: "m9" }), /no model local\/m9/);

	// No list: every model cycles, and a default changes nothing else.
	await page.call("global.setSetting", { key: "enabledModels", value: null, scope: "global" });
	await page.call("global.setDefaultModel", { provider: "local", id: "m1" });
	assert.equal(settings().enabledModels, undefined);
	assert.equal((await page.call("global.modelDefaults", null)).enabled, undefined);
});

test("a provider says how it is signed in, and a sign-in to one pi names no model for leaves the default alone", async () => {
	const local = async () => (await page.call("global.providers", null)).find(({ id }) => id === "local");
	assert.deepEqual(
		[(await local())?.auth, (await local())?.source, (await local())?.stale],
		["environment", "models.json", false],
	);
	const anthropic = (await page.call("global.providers", null)).find(({ id }) => id === "anthropic");
	assert.deepEqual([anthropic?.auth, anthropic?.subscription, anthropic?.source], ["none", true, undefined]);

	const { flow } = await page.call("global.login", { provider: "local", method: "api_key" });
	const asked = await page.pushed("global.login", ({ data }) => data.flow === flow && data.event.type === "prompt");
	assert.ok(asked.data.event.type === "prompt");
	await page.call("global.loginRespond", {
		flow,
		id: asked.data.event.request.id,
		response: { kind: "value", value: "k" },
	});
	const done = await page.pushed("global.login", ({ data }) => data.flow === flow && data.event.type === "done");
	// A provider of the person's own has no model pi names as its default: the saved one stays.
	assert.deepEqual(done.data.event, { type: "done" });
	assert.equal((await local())?.auth, "api_key");
	await page.call("global.logout", { provider: "local" });
	assert.equal((await local())?.auth, "environment");
});

test("the first sign-in to a provider pi names a model for makes that model the default", async () => {
	// An API key of the test's own, stored in the temporary agent directory; nothing is sent anywhere.
	const { flow } = await page.call("global.login", { provider: "anthropic", method: "api_key" });
	const asked = await page.pushed("global.login", ({ data }) => data.flow === flow && data.event.type === "prompt");
	assert.ok(asked.data.event.type === "prompt" && asked.data.event.request.kind === "input");
	assert.equal(asked.data.event.request.secret, true);
	const response = { kind: "value", value: "not-a-key" } as const;
	await page.call("global.loginRespond", { flow, id: asked.data.event.request.id, response });
	const done = await page.pushed("global.login", ({ data }) => data.flow === flow && data.event.type === "done");
	// The saved default, a model of the test's provider, can be used: it stays, and the sign-in names no model.
	assert.deepEqual(done.data.event, { type: "done" });

	// Without a usable default, the next sign-in's provider gives its own.
	await page.call("global.logout", { provider: "anthropic" });
	await page.call("global.setSetting", { key: "defaultModel", value: "gone", scope: "global" });
	const again = await page.call("global.login", { provider: "anthropic", method: "api_key" });
	const prompt = await page.pushed(
		"global.login",
		({ data }) => data.flow === again.flow && data.event.type === "prompt",
	);
	assert.ok(prompt.data.event.type === "prompt");
	await page.call("global.loginRespond", { flow: again.flow, id: prompt.data.event.request.id, response });
	const over = await page.pushed("global.login", ({ data }) => data.flow === again.flow && data.event.type === "done");
	assert.ok(over.data.event.type === "done");
	assert.deepEqual([over.data.event.error, over.data.event.model?.provider], [undefined, "anthropic"]);
	const { model } = await page.call("global.modelDefaults", null);
	assert.deepEqual(model, { provider: "anthropic", id: over.data.event.model?.id });
	assert.equal((await page.call("global.providers", null)).find(({ id }) => id === "anthropic")?.auth, "api_key");
	await page.call("global.logout", { provider: "anthropic" });
});

test("a provider added to models.json outside is signed in for every request a page starts with", async () => {
	const file = join(server.agentDir, "models.json");
	const good = readFileSync(file, "utf8");
	const { providers } = JSON.parse(good);
	writeFileSync(file, JSON.stringify({ providers: { ...providers, other: { ...providers.local, apiKey: "k" } } }));
	try {
		const [models, listed] = await Promise.all([
			page.call("global.models", null),
			page.call("global.providers", null),
			page.call("global.modelDefaults", null),
		]);
		assert.equal(models.find(({ provider }) => provider === "other")?.available, true);
		assert.equal(listed.find(({ id }) => id === "other")?.auth, "environment");
	} finally {
		writeFileSync(file, good);
	}
});

test("a broken models.json is reported with what is wrong", async () => {
	const file = join(server.agentDir, "models.json");
	const good = readFileSync(file, "utf8");
	writeFileSync(file, "{ not json");
	try {
		const { error, modelsFile } = await page.call("global.modelDefaults", null);
		assert.match(error ?? "", /^Failed to parse models\.json: .*\)$/);
		assert.equal(modelsFile, file);
	} finally {
		writeFileSync(file, good);
	}
});

test("pages and hosts hear of a change to models.json, but not while pi can't read the file", async () => {
	const file = join(server.agentDir, "models.json");
	const good = readFileSync(file, "utf8");
	const heard = () => page.pushed("global.changed", ({ data }) => data.what === "models");
	// The file is looked at once a second: after the wait, what the tests above wrote is told too.
	writeFileSync(file, `${good}\n`);
	await heard();
	await new Promise((resolve) => setTimeout(resolve, 3000));
	page.forget();
	writeFileSync(file, "{ not json");
	await new Promise((resolve) => setTimeout(resolve, 2500));
	assert.deepEqual(page.received("global.changed"), []);
	writeFileSync(file, good);
	await heard();
});

test("MCP servers are listed from mcp.json and switched in the file that defines them, or for a trusted project alone", async () => {
	const { servers, userFile, projectFile, errors } = await page.call("global.mcpServers", {});
	assert.equal(userFile, join(server.agentDir, "mcp.json"));
	assert.deepEqual([projectFile, errors], [undefined, []]);
	assert.deepEqual(
		servers.map(({ name, transport, target, state, oauth, exposure }) => [
			name,
			transport,
			target,
			state,
			oauth,
			exposure,
		]),
		[
			["notes", "stdio", "notes-server", "unknown", false, "codemode"],
			["docs", "http", "https://example.invalid/mcp", "unknown", true, "codemode"],
		],
	);

	await page.call("global.setMcpServer", { name: "notes", enabled: false, exposure: "direct", inProject: false });
	assert.deepEqual((await page.pushed("global.changed", ({ data }) => data.what === "mcp")).data, { what: "mcp" });
	const written = JSON.parse(readFileSync(userFile, "utf8")).mcpServers.notes;
	assert.deepEqual(written, { command: "notes-server", enabled: false, exposure: "direct" });
	const notes = (await page.call("global.mcpServers", {})).servers.find(({ name }) => name === "notes");
	assert.deepEqual([notes?.state, notes?.exposure], ["disabled", "direct"]);

	// For a project alone it is written into the project's file as an override, the person's file untouched. The
	// folder had no pi resources and so was trusted; it stays trusted now that it has one.
	await page.call("global.setMcpServer", { name: "docs", cwd: server.workDir, enabled: false, inProject: true });
	const project = join(server.workDir, ".pi", "mcp.json");
	assert.deepEqual(JSON.parse(readFileSync(project, "utf8")).mcpServers, { docs: { enabled: false } });
	const docs = (await page.call("global.mcpServers", { cwd: server.workDir })).servers.find(
		({ name }) => name === "docs",
	);
	assert.deepEqual([docs?.state, docs?.override, docs?.file], ["disabled", project, userFile]);
	assert.equal(
		(await page.call("global.mcpServers", {})).servers.find(({ name }) => name === "docs")?.state,
		"unknown",
	);
});

test("a folder's trust says whether it has resources and which saved decision holds", async () => {
	const trust = await page.call("global.trust", { cwd: server.workDir });
	assert.deepEqual([trust.trusted, trust.hasResources], [true, true]);
	assert.equal(trust.saved?.trusted, true);
	await page.call("global.setTrust", { cwd: server.workDir, trusted: false, parent: true });
	const after = await page.call("global.trust", { cwd: server.workDir });
	// The parent's decision replaced the folder's own.
	assert.deepEqual([after.trusted, after.saved?.path.endsWith("/work")], [false, false]);
});
