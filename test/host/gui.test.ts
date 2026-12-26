// The `pi-gui` MCP server as a script reaches it: the codemode namespace `mcp__pi_gui`, canvases that are the
// session's, a question held open for the person's answer, what a canvas sends back, and what the windows show.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { SessionEvent } from "../../src/protocol/session.ts";
import { calls, says, startHost, type TestHost } from "./harness.ts";

/** A reply that runs `code` as a codemode script. */
function script(code: string) {
	return calls("codemode", { code });
}

/** What the last script returned. */
async function returned(host: TestHost): Promise<unknown> {
	const { entries } = await host.request("session.snapshot", {});
	const result = entries.findLast((entry) => entry.type === "message" && entry.message.role === "toolResult");
	assert.ok(result?.type === "message" && result.message.role === "toolResult");
	const last = result.message.content.at(-1);
	assert.ok(last?.type === "text");
	return JSON.parse(last.text);
}

function isOpen(event: SessionEvent): event is Extract<SessionEvent, { type: "open" }> {
	return event.type === "open";
}

// A 1x1 PNG.
const DOT = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==";

const CANVASES = `
const gui = (name, args) => tools["mcp__pi_gui__" + name](args).then((result) => result.structuredContent);
await gui("canvas_show", { id: "plan", title: "Draft", kind: "markdown", content: "# Draft" });
const page = await gui("canvas_show", { title: "Page", kind: "html", content: "<p>Hello</p>" });
await gui("canvas_show", { id: "dot", title: "Dot", kind: "image", path: "dot.png" });
await gui("canvas_show", { id: "data", title: "Data", kind: "image", content: ${JSON.stringify(DOT)} });
await gui("canvas_update", { id: "plan", title: "Plan", content: "# Plan" });
const listed = await gui("canvas_list", {});
const read = await gui("canvas_read", { id: "plan" });
const closed = await gui("canvas_close", { id: page.id });
return { listed: listed.canvases.map((canvas) => canvas.title), read: read.content, closed, api: await api("pi-gui") };
`;

test("canvases a script shows are the session's, and are there again when it is reopened", async () => {
	const first = await startHost({
		replies: [script(CANVASES), says("Done.")],
		prepare: ({ cwd }) => writeFileSync(join(cwd, "dot.png"), Buffer.from(DOT, "base64")),
	});
	let file: string;
	try {
		await first.request("session.prompt", { text: "Show me the plan." });
		await first.agent("agent_settled");

		const snapshot = await first.request("session.snapshot", {});
		// pi keeps the prompt it sent as the transcript's system message, by section.
		const system = snapshot.entries.find((entry) => entry.type === "message" && entry.message.role === "system");
		assert.ok(system?.type === "message" && system.message.role === "system");
		assert.match(system.message.sections?.codemode ?? "", /\n- mcp__pi_gui: The pi-gui window the person is using: /);
		const result = (await returned(first)) as { listed: string[]; read: string; closed: unknown; api: string };
		assert.deepEqual(result.listed, ["Plan", "Page", "Dot", "Data"]);
		assert.deepEqual([result.read, result.closed], ["# Plan", { closed: true }]);
		assert.match(result.api, /canvas_show, canvas_update, canvas_list, canvas_read, canvas_close, canvas_wait, ask/);

		const shown = snapshot.state.canvases.map(({ id, title, kind, content, path }) => ({
			id,
			title,
			kind,
			content,
			path,
		}));
		assert.deepEqual(shown, [
			{ id: "plan", title: "Plan", kind: "markdown", content: "# Plan", path: undefined },
			{ id: "dot", title: "Dot", kind: "image", content: "", path: join(first.cwd, "dot.png") },
			{ id: "data", title: "Data", kind: "image", content: "", path: undefined },
		]);
		// Each show brings its pane forward on the page.
		const opened = first.events.filter(isOpen).map((event) => event.target);
		assert.deepEqual(opened.at(0), { kind: "pane", pane: "canvas", target: "plan" });
		// A picture given as a path stays a path in the session, and no picture's data is in the snapshot: the page
		// gets it when it asks.
		const kept = snapshot.entries.filter((entry) => entry.type === "custom" && entry.customType === "pi-gui:canvas");
		assert.equal(kept.length, 6);
		assert.ok(!JSON.stringify([kept, snapshot.state.canvases]).includes(DOT));
		for (const id of ["dot", "data"])
			assert.deepEqual(await first.request("session.canvasImage", { id }), { mimeType: "image/png", data: DOT });

		assert.ok(snapshot.file);
		file = readFileSync(snapshot.file, "utf8");
	} finally {
		await first.stop();
	}

	const again = await startHost({
		start: (cwd) => ({ kind: "open", file: join(cwd, "session.jsonl") }),
		prepare: ({ cwd }) => writeFileSync(join(cwd, "session.jsonl"), file),
	});
	try {
		const { state } = await again.request("session.snapshot", {});
		assert.deepEqual(
			state.canvases.map(({ id, title, content }) => ({ id, title, content })),
			[
				{ id: "plan", title: "Plan", content: "# Plan" },
				{ id: "dot", title: "Dot", content: "" },
				{ id: "data", title: "Data", content: "" },
			],
		);
		// The file of the first is gone with its folder; the data of the second is in the session.
		await assert.rejects(again.request("session.canvasImage", { id: "dot" }), /No such file/);
		assert.equal((await again.request("session.canvasImage", { id: "data" })).data, DOT);
		// The person's own way to remove one.
		await again.request("session.closeCanvas", { id: "dot" });
		assert.deepEqual(
			(await again.request("session.snapshot", {})).state.canvases.map((canvas) => canvas.id),
			["plan", "data"],
		);
	} finally {
		await again.stop();
	}
});

const QUESTIONS = `
const ask = (args) => tools.mcp__pi_gui__ask(args).then((result) => result.structuredContent);
const first = await ask({
	title: "Before I start",
	reason: "The migration can't be undone.",
	questions: [
		{ id: "name", question: "What should the table be called?", kind: "text" },
		{ question: "Which databases?", kind: "choice", options: ["Postgres", { label: "SQLite", description: "A file" }], multiple: true, allowOther: true },
	],
});
const second = await ask({ questions: [{ question: "Go on?", kind: "choice", options: ["Yes", "No"] }] });
return { first, second };
`;

test("ask holds its call open for the person's answers, and says when they decline", async () => {
	const host = await startHost({ replies: [script(QUESTIONS), says("Done.")] });
	try {
		await host.request("session.prompt", { text: "Migrate." });
		const asked = await host.until((event) => event.type === "ui_request");
		assert.ok(asked.type === "ui_request" && asked.request.kind === "form");
		const { id, timeoutAt, ...form } = asked.request;
		assert.equal(timeoutAt, undefined);
		assert.deepEqual(form, {
			kind: "form",
			title: "Before I start",
			reason: "The migration can't be undone.",
			questions: [
				{
					id: "name",
					kind: "text",
					question: "What should the table be called?",
					placeholder: undefined,
					multiline: false,
				},
				{
					id: "q2",
					kind: "choice",
					question: "Which databases?",
					options: [
						{ label: "Postgres", description: undefined },
						{ label: "SQLite", description: "A file" },
					],
					multiple: true,
					allowOther: true,
				},
			],
		});
		const answers = { name: "events", q2: ["SQLite", "DuckDB"] };
		await host.request("session.uiRespond", { id, response: { kind: "value", value: answers } });

		const again = await host.until((event) => event.type === "ui_request");
		assert.ok(again.type === "ui_request" && again.request.kind === "form");
		assert.equal(again.request.title, "Question");
		await host.request("session.uiRespond", { id: again.request.id, response: { kind: "cancelled" } });

		await host.agent("agent_settled");
		assert.deepEqual(await returned(host), {
			first: { status: "answered", answers },
			second: { status: "declined", answers: {} },
		});
	} finally {
		await host.stop();
	}
});

const BUTTON = `
const gui = (name, args) => tools["mcp__pi_gui__" + name](args).then((result) => result.structuredContent);
const { id } = await gui("canvas_show", { id: "vote", title: "Vote", kind: "html", content: "<button onclick=\\"pi.send({ pressed: 'yes' })\\">Yes</button>" });
const waited = await gui("canvas_wait", { id });
return { waited, later: await gui("canvas_wait", { timeout: 0.05 }) };
`;

test("what an html canvas sends reaches the script that waits for it", async () => {
	const host = await startHost({ replies: [script(BUTTON), says("Done.")] });
	try {
		await host.request("session.prompt", { text: "Let me vote." });
		await host.until(isOpen);
		await host.request("session.canvasEvent", { id: "vote", value: { pressed: "yes" } });
		await host.agent("agent_settled");
		assert.deepEqual(await returned(host), {
			waited: { status: "received", id: "vote", value: { pressed: "yes" } },
			later: { status: "timed_out" },
		});
		await assert.rejects(host.request("session.canvasEvent", { id: "gone", value: 1 }), /There is no canvas "gone"/);
	} finally {
		await host.stop();
	}
});

const STATE = `
const state = () => tools.mcp__pi_gui__gui_state({}).then((result) => result.structuredContent);
return { shown: await state(), unseen: await state() };
`;

test("gui_state answers the windows that show the session, and none when no page says", async () => {
	const host = await startHost({ replies: [script(STATE), says("Done.")] });
	try {
		await host.request("session.prompt", { text: "Tighten what I selected." });
		const asked = await host.until((event) => event.type === "gui_state");
		assert.ok(asked.type === "gui_state");
		const window = {
			visible: true,
			focused: true,
			panes: [
				{ pane: "conversation", visible: true, focused: true },
				{ pane: "canvas", target: "plan", visible: true, focused: false, selection: "Ship on Friday." },
				{ pane: "info", visible: false, focused: false },
			],
		};
		// Two pages follow the session: one has another session on its screen.
		await host.request("session.guiState", { id: asked.id, window: null });
		await host.request("session.guiState", { id: asked.id, window });
		// Nobody answers the second question.
		await host.until((event) => event.type === "gui_state");
		await host.agent("agent_settled");
		assert.deepEqual(await returned(host), { shown: { windows: [window] }, unseen: { windows: [] } });
		// An answer after the question is over changes nothing.
		assert.equal(await host.request("session.guiState", { id: asked.id, window }), null);
	} finally {
		await host.stop();
	}
});

const TERMINALS = `
const gui = (name, args) => tools["mcp__pi_gui__" + name](args).then((result) => result.structuredContent);
const opened = await gui("terminal_open", { cwd: "src" });
await gui("terminal_write", { terminal: opened.terminal, data: "make\\r" });
const read = await gui("terminal_read", { terminal: opened.terminal, lines: 2 });
const listed = await gui("terminal_list", {});
const gone = await tools.mcp__pi_gui__terminal_read({ terminal: 7 }).then((result) => result.content[0].text, (error) => error.message);
return { opened, read, listed, gone };
`;

test("a script opens, types into, reads and lists the session's terminals, which the server holds", async () => {
	const asked: unknown[] = [];
	// A terminal 20 wide: its last line of output is wrapped, and a prompt waits under it.
	const data = "$ make\r\ncc -o pi pi.c\r\n\x1b[32mbuilt\x1b[0m in a folder with a long name\r\n$ ";
	const host = await startHost({
		replies: [script(TERMINALS), says("Done.")],
		server: (method, params) => {
			asked.push([method, params]);
			const { cwd, number } = (params ?? {}) as { cwd: string; number: number };
			if (method === "terminal.open") return { id: "a", number: 1, cwd, exited: undefined };
			if (method === "terminal.list") return [{ id: "a", number: 1, cwd: "/work", exited: 2 }];
			if (number !== 1) throw new Error(`This session has no terminal ${number}.`);
			return method === "terminal.read" ? { data, cols: 20, rows: 4, exited: undefined } : null;
		},
	});
	try {
		await host.request("session.prompt", { text: "Build it in a terminal." });
		await host.agent("agent_settled");
		const { gone, ...answered } = (await returned(host)) as { gone: string };
		assert.deepEqual(answered, {
			opened: { terminal: 1, cwd: join(host.cwd, "src") },
			read: { text: "built in a folder with a long name\n$" },
			listed: { terminals: [{ terminal: 1, cwd: "/work", exitCode: 2 }] },
		});
		assert.match(gone, /This session has no terminal 7/);
		assert.deepEqual(asked.slice(0, 2), [
			["terminal.open", { cwd: join(host.cwd, "src") }],
			["terminal.write", { number: 1, data: "make\r" }],
		]);
	} finally {
		await host.stop();
	}
});
