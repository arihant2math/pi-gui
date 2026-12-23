// What the person does besides writing to the model: a `!` command, and answering a question an extension asks.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { startHost } from "./harness.ts";

test("a ! command streams its output and joins the transcript", async () => {
	const host = await startHost();
	try {
		const result = await host.request("session.bash", { command: "echo out; exit 3", excludeFromContext: false });
		assert.deepEqual(result, { exitCode: 3, cancelled: false });
		const output = host.events.flatMap((event) =>
			event.type === "agent" && event.event.type === "bash_execution_update" ? [event.event.delta] : [],
		);
		assert.equal(output.join(""), "out\n");
		const running = host.events.flatMap((event) =>
			event.type === "state" && event.patch.activity ? [event.patch.activity.bash] : [],
		);
		assert.deepEqual(running, [true, false]);

		const { entries } = await host.request("session.snapshot", {});
		const last = entries.at(-1);
		assert.ok(last?.type === "message" && last.message.role === "bashExecution");
		assert.deepEqual(
			[last.message.command, last.message.output, last.message.exitCode],
			["echo out; exit 3", "out\n", 3],
		);
	} finally {
		await host.stop();
	}
});

// An extension in the place of an allowed package: the lock loads it by its path.
const EXTENSION = `
export default function (pi) {
	pi.registerCommand("pick", {
		description: "Pick a colour",
		handler: async (_args, ctx) => {
			const choice = await ctx.ui.select("Pick one", ["red", "green"]);
			ctx.ui.setStatus("pick", ctx.ui.theme.fg("accent", String(choice)));
		},
	});
}
`;

test("an extension's question reaches the person and takes the answer", async () => {
	const host = await startHost({
		prepare: ({ agentDir }) => {
			const dir = join(agentDir, "npm", "node_modules", "pi-ghostty");
			mkdirSync(dir, { recursive: true });
			writeFileSync(
				join(dir, "package.json"),
				JSON.stringify({ name: "pi-ghostty", pi: { extensions: ["./index.js"] } }),
			);
			writeFileSync(join(dir, "index.js"), EXTENSION);
		},
	});
	try {
		const { state } = await host.request("session.snapshot", {});
		assert.ok(state.commands.some((command) => command.name === "pick" && command.kind === "extension"));

		const handled = host.request("session.prompt", { text: "/pick" });
		const asked = await host.until((event) => event.type === "ui_request");
		assert.ok(asked.type === "ui_request" && asked.request.kind === "select");
		assert.deepEqual([asked.request.title, asked.request.options], ["Pick one", ["red", "green"]]);
		assert.deepEqual((await host.request("session.snapshot", {})).requests, [asked.request]);
		assert.equal(host.summaries.at(-1)?.status, "waiting");

		await host.request("session.uiRespond", { id: asked.request.id, response: { kind: "value", value: "green" } });
		assert.deepEqual(await handled, { disposition: "handled" });
		const dismissed = await host.until((event) => event.type === "ui_dismiss");
		assert.ok(dismissed.type === "ui_dismiss" && dismissed.id === asked.request.id);
		const shown = await host.until((event) => event.type === "state" && event.patch.ui !== undefined);
		assert.ok(shown.type === "state");
		const status = shown.patch.ui?.statuses.pick;
		assert.equal(status?.text, "green");
		assert.match(status?.html ?? "", /^<span style="color:rgb\(\d+,\d+,\d+\)">green<\/span>$/);
		assert.equal(host.summaries.at(-1)?.status, "idle");
		await assert.rejects(
			host.request("session.uiRespond", { id: asked.request.id, response: { kind: "cancelled" } }),
			/no longer open/,
		);
	} finally {
		await host.stop();
	}
});

test("a folder with its own pi resources is not trusted until the person says so", async () => {
	const host = await startHost({
		prepare: ({ cwd }) => {
			mkdirSync(join(cwd, ".pi", "prompts"), { recursive: true });
			writeFileSync(join(cwd, ".pi", "prompts", "local.md"), "Do the local thing.");
		},
	});
	try {
		const before = await host.request("session.snapshot", {});
		assert.equal(before.state.projectTrusted, false);
		assert.ok(!before.state.commands.some((command) => command.name === "local"));
		const [question] = before.requests;
		assert.ok(question.kind === "select");
		assert.match(question.title, /^Trust project folder\?/);
		assert.deepEqual(
			question.options.map((option) => option.replace(/ \(\/.*\)$/, "")),
			[
				"Trust",
				"Trust parent folder",
				"Trust (this session only)",
				"Do not trust",
				"Do not trust (this session only)",
			],
		);

		await host.request("session.uiRespond", { id: question.id, response: { kind: "value", value: "Trust" } });
		const reloaded = await host.until((event) => event.type === "snapshot");
		assert.ok(reloaded.type === "snapshot");
		assert.equal(reloaded.snapshot.state.projectTrusted, true);
		assert.ok(
			reloaded.snapshot.state.commands.some((command) => command.name === "local" && command.kind === "prompt"),
		);
		assert.deepEqual(Object.values(JSON.parse(readFileSync(join(host.agentDir, "trust.json"), "utf8"))), [true]);
	} finally {
		await host.stop();
	}
});
