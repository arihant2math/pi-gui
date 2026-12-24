// What the person does besides writing to the model: a `!` command, and answering a question an extension asks.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { ProjectTrustStore } from "@earendil-works/pi-coding-agent";
import type { StyledText } from "../../src/protocol/session.ts";
import { startHost, type TestHost } from "./harness.ts";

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
		assert.deepEqual(running, ["echo out; exit 3", undefined]);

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

test("a snapshot carries the ! command that runs, with its output so far, until its entry does", async () => {
	const host = await startHost();
	try {
		const command = "echo out; sleep 30";
		const ended = host.request("session.bash", { command, excludeFromContext: false });
		await host.until((event) => event.type === "state" && event.patch.activity?.bash === command);
		assert.equal((await host.request("session.snapshot", {})).bash?.command, command);
		await host.agent("bash_execution_update");
		assert.deepEqual((await host.request("session.snapshot", {})).bash, { command, output: "out\n" });

		await host.request("session.abortBash", {});
		assert.equal((await ended).cancelled, true);
		const { bash, entries } = await host.request("session.snapshot", {});
		assert.equal(bash, undefined);
		const last = entries.at(-1);
		assert.ok(last?.type === "message" && last.message.role === "bashExecution");
	} finally {
		await host.stop();
	}
});

test("a ! command goes on through a reload, and the session stays at work until it ends", async () => {
	const host = await startHost();
	try {
		const command = "echo out; sleep 30";
		const ended = host.request("session.bash", { command, excludeFromContext: false });
		await host.agent("bash_execution_update");
		await host.request("session.reload", {});
		assert.equal((await host.request("session.snapshot", {})).state.activity.bash, command);
		assert.equal(host.summaries.at(-1)?.status, "working");

		await host.request("session.abortBash", {});
		assert.equal((await ended).cancelled, true);
		assert.equal((await host.request("session.snapshot", {})).state.activity.bash, undefined);
		assert.equal(host.summaries.at(-1)?.status, "idle");
	} finally {
		await host.stop();
	}
});

const EXTENSION = `
export default function (pi) {
	pi.registerCommand("pick", {
		description: "Pick a colour",
		handler: async (_args, ctx) => {
			const choice = await ctx.ui.select("Pick one", ["red", "green"]);
			ctx.ui.setStatus("pick", ctx.ui.theme.fg("accent", String(choice)));
		},
	});
	pi.registerShortcut("ctrl+shift+y", {
		description: "Say hello",
		handler: (ctx) => ctx.ui.setStatus("pick", ctx.ui.theme.fg("accent", "hello")),
	});
}
`;

const PACKAGES = { packages: ["npm:pi-ghostty"] };

/** Put `EXTENSION` in the place of an allowed package, installed as pi's settings name it: the lock loads it. */
function installExtension(agentDir: string): void {
	const dir = join(agentDir, "npm", "node_modules", "pi-ghostty");
	mkdirSync(dir, { recursive: true });
	const manifest = { name: "pi-ghostty", version: "1.0.0", pi: { extensions: ["./index.js"] } };
	writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
	writeFileSync(join(dir, "index.js"), EXTENSION);
	writeFileSync(join(agentDir, "settings.json"), JSON.stringify(PACKAGES));
}

/** The next `pick` status an extension shows. */
async function nextStatus(host: TestHost): Promise<StyledText | undefined> {
	const shown = await host.until((event) => event.type === "state" && event.patch.ui !== undefined);
	assert.ok(shown.type === "state");
	return shown.patch.ui?.statuses.pick;
}

test("an extension's question reaches the person and takes the answer", async () => {
	const host = await startHost({ prepare: ({ agentDir }) => installExtension(agentDir) });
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
		const status = await nextStatus(host);
		assert.equal(status?.text, "green");
		// No theme is set, so the colour is one of the basic sixteen, which the page draws in its own.
		assert.match(status?.html ?? "", /^<span style="color:var\(--ansi-\d+,#[0-9a-f]{6}\)">green<\/span>$/);
		assert.equal(host.summaries.at(-1)?.status, "idle");
		await assert.rejects(
			host.request("session.uiRespond", { id: asked.request.id, response: { kind: "cancelled" } }),
			/no longer open/,
		);
	} finally {
		await host.stop();
	}
});

test("an extension's shortcut runs, coloured by pi's theme setting as it is and as it becomes", async () => {
	const settings = (agentDir: string, theme: string, enabled = true) =>
		writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ ...PACKAGES, theme, compaction: { enabled } }));
	const host = await startHost({
		prepare: ({ agentDir }) => {
			installExtension(agentDir);
			settings(agentDir, "light");
		},
	});
	try {
		const { state } = await host.request("session.snapshot", {});
		assert.deepEqual(state.shortcuts, [{ key: "ctrl+shift+y", description: "Say hello" }]);
		assert.deepEqual(await host.request("session.shortcut", { key: "ctrl+x" }), { handled: false });

		const colour = /^<span style="color:(rgb\(\d+,\d+,\d+\))">hello<\/span>$/;
		assert.deepEqual(await host.request("session.shortcut", { key: "Ctrl+Shift+Y" }), { handled: true });
		const light = (await nextStatus(host))?.html.match(colour)?.[1];
		assert.ok(light, "a named theme has colours of its own");

		// The other setting only tells when the host has read the file again.
		settings(host.agentDir, "dark", false);
		host.changed("settings");
		await host.until((event) => event.type === "state" && event.patch.autoCompaction === false);
		await host.request("session.shortcut", { key: "ctrl+shift+y" });
		const dark = (await nextStatus(host))?.html.match(colour)?.[1];
		assert.ok(dark && dark !== light);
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
		// Marked as the trust question: the page words its five answers, which are pi's.
		assert.equal(question.trust?.folder, realpathSync(before.cwd));
		assert.equal(question.trust?.parent, dirname(realpathSync(before.cwd)));
		assert.deepEqual(question.options, ["trust", "trustParent", "trustOnce", "distrust", "distrustOnce"]);

		await host.request("session.uiRespond", { id: question.id, response: { kind: "value", value: "trust" } });
		const reloaded = await host.until((event) => event.type === "snapshot");
		assert.ok(reloaded.type === "snapshot");
		assert.equal(reloaded.snapshot.state.projectTrusted, true);
		assert.ok(
			reloaded.snapshot.state.commands.some((command) => command.name === "local" && command.kind === "prompt"),
		);
		assert.deepEqual(Object.values(JSON.parse(readFileSync(join(host.agentDir, "trust.json"), "utf8"))), [true]);
		// The folder's other sessions and Settings hear of what was saved.
		assert.deepEqual(host.changes, ["settings"]);
	} finally {
		await host.stop();
	}
});

test("a trust decision made in Settings reaches an open session, and takes its question back", async () => {
	const host = await startHost({
		prepare: ({ cwd }) => {
			mkdirSync(join(cwd, ".pi", "prompts"), { recursive: true });
			writeFileSync(join(cwd, ".pi", "prompts", "local.md"), "Do the local thing.");
		},
	});
	try {
		const [question] = (await host.request("session.snapshot", {})).requests;
		// As the server does for Settings: the decision is saved, and every host hears that settings changed.
		const decide = async (trusted: boolean) => {
			new ProjectTrustStore(host.agentDir).set(host.cwd, trusted);
			host.changed("settings");
			const reloaded = await host.until((event) => event.type === "snapshot");
			assert.ok(reloaded.type === "snapshot");
			return reloaded.snapshot;
		};
		const local = (commands: { name: string }[]) => commands.some((command) => command.name === "local");
		const trusted = await decide(true);
		assert.ok(host.events.some((event) => event.type === "ui_dismiss" && event.id === question.id));
		assert.deepEqual(
			[trusted.requests, trusted.state.projectTrusted, local(trusted.state.commands)],
			[[], true, true],
		);
		const distrusted = await decide(false);
		assert.deepEqual([distrusted.state.projectTrusted, local(distrusted.state.commands)], [false, false]);
	} finally {
		await host.stop();
	}
});
