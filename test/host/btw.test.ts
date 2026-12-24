// The side chat: it answers beside a running main conversation with that conversation's context, keeps its thread in
// the main session's file in pi-btw's formats, hands it over as a message of the person's, and starts over.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { SessionEntry, SessionEvent } from "../../src/protocol/session.ts";
import { type Reply, says, startHost, type TestHost } from "./harness.ts";

const LONG = "word ".repeat(150);

/** Wait until the side chat has sent an event `match` accepts. */
async function side(host: TestHost, match: (event: SessionEvent) => boolean): Promise<SessionEvent> {
	for (;;) {
		const found = host.others.find((event) => event.conversation === "side" && match(event));
		if (found) return found;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
}

/** Wait until the side chat is done with what it was asked. */
function answered(host: TestHost): Promise<SessionEvent> {
	return side(host, (event) => event.type === "state" && event.patch.side?.busy === false);
}

function texts(entries: SessionEntry[], role: "user" | "assistant"): string[] {
	return entries.flatMap((entry) =>
		entry.type === "message" && entry.message.role === role ? [JSON.stringify(entry.message.content)] : [],
	);
}

function custom(entries: SessionEntry[], type: string): unknown[] {
	return entries.flatMap((entry) => (entry.type === "custom" && entry.customType === type ? [entry.data] : []));
}

/** A message's content that is one text, as `texts` gives it. */
function asText(text: string): string {
	return JSON.stringify([{ type: "text", text }]);
}

/** Everything a request, or a message of one, says. */
function said(request: object): string {
	return JSON.stringify(request);
}

test("a side question is answered during a main run, with the main conversation's context", async () => {
	const replies: Reply[] = [says("Noted."), says(LONG), says("Heron.")];
	const host = await startHost({ tokensPerSecond: 100, replies });
	try {
		await host.request("session.prompt", { text: "The secret word is heron." });
		await host.agent("agent_settled");
		await host.request("session.prompt", { text: "Now write for a while." });
		await host.until((event) => event.type === "agent" && event.event.type === "message_update");

		assert.deepEqual(await host.request("session.prompt", { conversation: "side", text: "What is the word?" }), {
			disposition: "started",
		});
		await answered(host);
		const main = await host.request("session.snapshot", {});
		assert.equal(main.state.activity.running, true, "the main run goes on");

		const request = host.requests()[2];
		assert.match(said(request), /The secret word is heron\./, "the side session read the main branch");
		assert.match(said(request), /You are having an aside conversation with the user/);
		assert.match(said(request), /Available tools in this BTW session: read, bash, edit, write\./);
		assert.match(JSON.stringify(request.messages.at(-1)), /What is the word\?/);

		const snapshot = await host.request("session.snapshot", { conversation: "side" });
		assert.equal(snapshot.conversation, "side");
		assert.match(texts(snapshot.entries, "user").join(), /What is the word\?/);
		assert.match(texts(snapshot.entries, "assistant").join(), /Heron\./);
		assert.doesNotMatch(JSON.stringify(snapshot.entries), /secret word|write for a while/);

		await host.agent("agent_settled");
		const { entries, file } = await host.request("session.snapshot", {});
		assert.equal(texts(entries, "user").length, 2, "the side question is no message of the main conversation");
		const [exchange] = custom(entries, "btw-thread-entry") as Record<string, unknown>[];
		const { timestamp, usage, api, ...rest } = exchange;
		assert.deepEqual(rest, {
			question: "What is the word?",
			thinking: "",
			answer: "Heron.",
			provider: "faux",
			model: "faux-1",
			thinkingLevel: main.state.thinkingLevel,
			workspaceIdentity: `local:${main.cwd}`,
		});
		assert.equal(typeof timestamp, "number");
		assert.equal(typeof api, "string");
		const { totalTokens } = usage as { totalTokens: number };
		assert.equal(snapshot.state.stats.tokens.total, totalTokens, "the side chat's stats count its thread alone");

		// Another host opens the file: the thread is there again.
		const copy = readFileSync(file as string, "utf8");
		const reopened = await startHost({
			prepare: ({ cwd }) => writeFileSync(join(cwd, "session.jsonl"), copy),
			start: (cwd) => ({ kind: "open", file: join(cwd, "session.jsonl") }),
		});
		try {
			const again = await reopened.request("session.snapshot", { conversation: "side" });
			assert.match(texts(again.entries, "user").join(), /What is the word\?/);
			assert.match(texts(again.entries, "assistant").join(), /Heron\./);
		} finally {
			await reopened.stop();
		}
	} finally {
		await host.stop();
	}
});

test("a side question asked during tool calls reads which of them run and what the others answered", async () => {
	// Each call ends when the test makes its file.
	const wait = (name: string) => ({
		type: "toolCall" as const,
		id: `call-${name}`,
		name: "bash",
		arguments: { command: `until [ -e ${name} ]; do sleep 0.05; done; echo ${name} is over` },
	});
	const both: Reply = { content: [wait("one"), wait("two")], stopReason: "toolUse" };
	const host = await startHost({ replies: [both, says("Two run."), says("One runs."), says("Done.")] });
	const ended = (event: SessionEvent) => event.type === "agent" && event.event.type === "tool_execution_end";
	/** The results the last request had, by call: the text and whether it is an error. */
	const results = () =>
		host
			.requests()
			.at(-1)
			?.messages.flatMap((message) =>
				message.role === "toolResult" ? [[message.toolCallId, texted(message.content), message.isError]] : [],
			);
	const texted = (content: { type: string; text?: string }[]) => content.map((part) => part.text).join("");
	const running = "[This call is running right now, while the user asks. Its result comes when it ends.]";
	try {
		await host.request("session.prompt", { text: "Wait for both." });
		for (let begun = 0; begun < 2; begun++) await host.agent("tool_execution_start");

		await host.request("session.prompt", { conversation: "side", text: "What runs?" });
		await answered(host);
		assert.deepEqual(results(), [
			["call-one", running, false],
			["call-two", running, false],
		]);

		// pi writes the results down once both ended; the side chat knows the first before that.
		writeFileSync(join(host.cwd, "one"), "");
		await host.until(ended);
		host.others.length = 0;
		await host.request("session.prompt", { conversation: "side", text: "And now?" });
		await answered(host);
		assert.deepEqual(results(), [
			["call-one", "one is over\n", false],
			["call-two", running, false],
		]);

		writeFileSync(join(host.cwd, "two"), "");
		await host.agent("agent_settled");
		assert.deepEqual(results(), [
			["call-one", "one is over\n", false],
			["call-two", "two is over\n", false],
		]);
	} finally {
		await host.stop();
	}
});

test("a hand-over reaches the main conversation as a follow-up of its run, and the thread starts over", async () => {
	const host = await startHost({ tokensPerSecond: 100, replies: [says("Use a queue."), says(LONG), says("Done.")] });
	try {
		await host.request("session.prompt", { conversation: "side", text: "How would you do it?" });
		await answered(host);
		await host.request("session.prompt", { text: "Start." });
		await host.until((event) => event.type === "agent" && event.event.type === "message_update");

		await host.request("session.sideHandoff", { instructions: "Do it that way." });
		const message =
			"Here is a side conversation I had. Do it that way.\n\nUser: How would you do it?\nAssistant: Use a queue.";
		const { state } = await host.request("session.snapshot", {});
		assert.deepEqual(state.queue.followUp, [message], "it waits for the run going on");
		const emptied = await host.request("session.snapshot", { conversation: "side" });
		assert.deepEqual(emptied.entries, []);

		await host.agent("agent_settled");
		const { entries } = await host.request("session.snapshot", {});
		assert.deepEqual(texts(entries, "user").slice(1), [asText(message)]);
		assert.match(texts(entries, "assistant").at(-1) as string, /Done\./);
		const [reset] = custom(entries, "btw-thread-reset") as { timestamp: number; mode: string }[];
		assert.equal(reset.mode, "contextual");
		assert.equal(typeof reset.timestamp, "number");
	} finally {
		await host.stop();
	}
});

test("a summary is handed to an idle main conversation and starts a run; a question asked meanwhile comes back", async () => {
	const replies: Reply[] = [says("Use a queue."), says("A queue was chosen."), says("Done.")];
	const host = await startHost({ tokensPerSecond: 20, replies });
	try {
		await host.request("session.prompt", { conversation: "side", text: "How would you do it?" });
		await answered(host);
		const handed = host.request("session.sideHandoff", { summarize: true });
		const meanwhile = await host.request("session.prompt", { conversation: "side", text: "And then?" });
		assert.equal(meanwhile.disposition, "queued", "a question asked meanwhile waits for the hand-over");
		await handed;
		const back = await side(host, (event) => event.type === "editor");
		assert.deepEqual(back.type === "editor" && [back.op, back.text], ["front", "And then?"]);
		await host.agent("agent_settled");

		const summary = host.requests()[1];
		assert.doesNotMatch(said(summary), /BTW session/, "or the summary says that the side chat had no tools");
		assert.doesNotMatch(said(summary), /a coding assistant running inside pi/, "not the main one's system prompt");
		// The thread is set apart and what to do with it comes last, or a small model goes on with the thread.
		assert.match(
			said(summary.messages.at(-1) as object),
			/<conversation>\\nUser: How would you do it\?\\nAssistant: Use a queue\.\\n<\/conversation>\\n\\nSummarize the side conversation concisely\./,
		);
		const { entries } = await host.request("session.snapshot", {});
		const message = "Here is a summary of a side conversation I had:\n\nA queue was chosen.";
		assert.deepEqual(texts(entries, "user"), [asText(message)]);
		assert.match(texts(entries, "assistant").at(-1) as string, /Done\./);
	} finally {
		await host.stop();
	}
});

test("questions wait their turn, and a model of the side chat's own answers them", async () => {
	const host = await startHost({ tokensPerSecond: 100, replies: [says("word ".repeat(40)), says("Second.")] });
	try {
		await host.request("session.setModel", { conversation: "side", provider: "faux", id: "faux-2", persist: false });
		assert.equal((await host.request("session.snapshot", {})).state.model?.id, "faux-1");

		const ask = (text: string) => host.request("session.prompt", { conversation: "side", text });
		assert.deepEqual(await ask("One?"), { disposition: "started" });
		assert.deepEqual(await ask("Two?"), { disposition: "queued" });
		const waiting = await host.request("session.snapshot", { conversation: "side" });
		assert.equal(waiting.state.model?.id, "faux-2");
		assert.deepEqual(waiting.state.queue.followUp, ["Two?"]);

		await answered(host);
		await host.request("session.setModel", { conversation: "side", provider: "faux", id: "faux-1", persist: false });
		const { entries } = await host.request("session.snapshot", {});
		const thread = custom(entries, "btw-thread-entry") as { question: string; model: string }[];
		assert.deepEqual(
			thread.map(({ question, model }) => [question, model]),
			[
				["One?", "faux-2"],
				["Two?", "faux-2"],
			],
		);
		const choices = custom(entries, "btw-model-override") as Record<string, unknown>[];
		assert.deepEqual(
			choices.map(({ action, provider, id }) => ({ action, provider, id })),
			[
				{ action: "set", provider: "faux", id: "faux-2" },
				{ action: "clear", provider: undefined, id: undefined },
			],
		);
		assert.equal((await host.request("session.snapshot", { conversation: "side" })).state.model?.id, "faux-1");
	} finally {
		await host.stop();
	}
});

test("cycling the side chat's model leaves the main conversation's alone, and brings the level pinned for a model", async () => {
	const host = await startHost({
		prepare: ({ agentDir }) =>
			writeFileSync(
				join(agentDir, "settings.json"),
				JSON.stringify({ enabledModels: ["faux/faux-1:high", "faux/faux-2"] }),
			),
	});
	try {
		const model = async (conversation: "main" | "side") => {
			const { state } = await host.request("session.snapshot", { conversation });
			return [state.model?.id, state.thinkingLevel];
		};
		const cycle = (direction: "forward" | "backward") =>
			host.request("session.cycleModel", { conversation: "side", direction });
		await host.request("session.setThinkingLevel", { level: "low", persist: false });

		assert.deepEqual(await cycle("forward"), { changed: true, scoped: true });
		assert.deepEqual(await model("side"), ["faux-2", "off"]);
		await cycle("forward");
		assert.deepEqual(await model("side"), ["faux-1", "high"], "after the last comes the first");
		await cycle("backward");
		assert.deepEqual(await model("side"), ["faux-2", "off"], "before the first comes the last");
		await cycle("backward");
		assert.deepEqual(await model("side"), ["faux-1", "high"]);
		assert.deepEqual(await model("main"), ["faux-1", "low"]);

		await host.request("session.setScopedModels", { models: [{ provider: "faux", id: "faux-1" }] });
		assert.deepEqual(await cycle("forward"), { changed: false, scoped: true });
		await host.request("session.setScopedModels", { models: [] });
		assert.deepEqual(await cycle("forward"), { changed: true, scoped: false });
		assert.deepEqual([(await model("side"))[0], (await model("main"))[0]], ["faux-2", "faux-1"]);
	} finally {
		await host.stop();
	}
});

test("the side chat's state has the models chosen for cycling and auto-compaction, and follows their changes", async () => {
	const host = await startHost({
		prepare: ({ agentDir }) =>
			writeFileSync(
				join(agentDir, "settings.json"),
				JSON.stringify({ enabledModels: ["faux/faux-2"], compaction: { enabled: false } }),
			),
	});
	try {
		const { state } = await host.request("session.snapshot", { conversation: "side" });
		assert.deepEqual([state.scopedModels.map(({ id }) => id), state.autoCompaction], [["faux-2"], false]);

		await host.request("session.setScopedModels", { models: [{ provider: "faux", id: "faux-1" }] });
		await side(host, (event) => event.type === "state" && event.patch.scopedModels?.[0]?.id === "faux-1");

		writeFileSync(join(host.agentDir, "settings.json"), JSON.stringify({ compaction: { enabled: true } }));
		host.changed("settings");
		await side(host, (event) => event.type === "state" && event.patch.autoCompaction === true);
	} finally {
		await host.stop();
	}
});

test("stopping an answer gives the waiting questions back and records nothing", async () => {
	const host = await startHost({ tokensPerSecond: 50, replies: [says(LONG), says("Never said.")] });
	try {
		await host.request("session.prompt", { conversation: "side", text: "One?" });
		await side(host, (event) => event.type === "agent" && event.event.type === "message_update");
		await host.request("session.prompt", { conversation: "side", text: "Two?" });
		await host.request("session.abort", { conversation: "side" });

		const back = await side(host, (event) => event.type === "editor");
		assert.deepEqual(back.type === "editor" && [back.op, back.text], ["front", "Two?"]);
		await side(host, (event) => event.type === "state" && event.patch.side?.busy === false);
		const { entries, state } = await host.request("session.snapshot", { conversation: "side" });
		assert.deepEqual(state.queue.followUp, []);
		assert.deepEqual(texts(entries, "user"), [asText("One?")]);
		const last = entries.at(-1);
		assert.ok(last?.type === "message" && last.message.role === "assistant");
		assert.equal(last.message.stopReason, "aborted");
		assert.deepEqual(custom((await host.request("session.snapshot", {})).entries, "btw-thread-entry"), []);
	} finally {
		await host.stop();
	}
});

/** A session file as pi with pi-btw leaves it: an old thread, a reset, then a thread of two exchanges. */
function sessionWithThread(cwd: string): string {
	const at = "2026-01-01T00:00:00.000Z";
	const exchange = (question: string, answer: string) => ({
		question,
		thinking: "Thinking it over.",
		answer,
		provider: "anthropic",
		model: "claude-opus-4-5",
		api: "anthropic-messages",
		thinkingLevel: "high",
		timestamp: 1767225600000,
		usage: {
			input: 2,
			output: 40,
			cacheRead: 0,
			cacheWrite: 900,
			totalTokens: 942,
			cost: { input: 0, output: 0.001, cacheRead: 0, cacheWrite: 0.005, total: 0.006 },
		},
		workspaceIdentity: `local:${cwd}`,
	});
	const note = (id: string, parentId: string, customType: string, data: object) => ({
		type: "custom",
		customType,
		data,
		id,
		parentId,
	});
	const lines: object[] = [
		{ type: "session", version: 3, id: "01900000-0000-7000-8000-000000000000", cwd },
		{
			type: "message",
			id: "a1",
			parentId: null,
			message: { role: "user", content: [{ type: "text", text: "Build the parser." }], timestamp: 1 },
		},
		note("a2", "a1", "btw-thread-entry", exchange("Old?", "Old.")),
		note("a3", "a2", "btw-thread-reset", { timestamp: 2, mode: "tangent" }),
		note("a4", "a3", "btw-thread-entry", exchange("First?", "First.")),
		note("a5", "a4", "btw-thread-entry", exchange("Second?", "Second.")),
	];
	return `${lines.map((line) => JSON.stringify({ timestamp: at, ...line })).join("\n")}\n`;
}

test("a thread pi-btw wrote in a terminal is restored, goes on without the main context, and is reset", async () => {
	const host = await startHost({
		replies: [says("Third.")],
		prepare: ({ cwd }) => writeFileSync(join(cwd, "session.jsonl"), sessionWithThread(cwd)),
		start: (cwd) => ({ kind: "open", file: join(cwd, "session.jsonl") }),
	});
	try {
		const restored = await host.request("session.snapshot", { conversation: "side" });
		assert.deepEqual(restored.state.side, { mode: "tangent", busy: false });
		assert.deepEqual(texts(restored.entries, "user"), ["First?", "Second?"].map(asText));
		const answers = restored.entries.filter(
			(entry) => entry.type === "message" && entry.message.role === "assistant",
		);
		assert.match(JSON.stringify(answers[0]), /Thinking it over\..*First\./);

		await host.request("session.prompt", { conversation: "side", text: "Third?" });
		await answered(host);
		const [request] = host.requests();
		assert.doesNotMatch(said(request), /Build the parser/, "a tangent reads nothing of the main conversation");
		assert.match(said(request), /Continue this thread\..*First\?.*First\..*Second\?.*Second\..*Third\?/);

		await host.request("session.sideReset", {});
		const reset = await host.request("session.snapshot", { conversation: "side" });
		assert.deepEqual(reset.entries, []);
		assert.deepEqual(reset.state.side, { mode: "contextual", busy: false });
		const { entries } = await host.request("session.snapshot", {});
		assert.equal((custom(entries, "btw-thread-reset").at(-1) as { mode: string }).mode, "contextual");
		assert.deepEqual(texts(entries, "user"), [asText("Build the parser.")], "the main conversation is as it was");
	} finally {
		await host.stop();
	}
});

test("stopping a summary hands nothing over and keeps the thread", async () => {
	const host = await startHost({
		tokensPerSecond: 50,
		replies: [says(LONG)],
		prepare: ({ cwd }) => writeFileSync(join(cwd, "session.jsonl"), sessionWithThread(cwd)),
		start: (cwd) => ({ kind: "open", file: join(cwd, "session.jsonl") }),
	});
	try {
		const handed = host.request("session.sideHandoff", { summarize: true });
		await side(host, (event) => event.type === "state" && event.patch.activity?.running === true);
		await host.request("session.abort", { conversation: "side" });
		await assert.rejects(handed, /The summary was stopped\./);
		const { entries } = await host.request("session.snapshot", { conversation: "side" });
		assert.deepEqual(texts(entries, "user"), ["First?", "Second?"].map(asText));
		const main = await host.request("session.snapshot", {});
		assert.deepEqual(texts(main.entries, "user"), [asText("Build the parser.")]);
	} finally {
		await host.stop();
	}
});
