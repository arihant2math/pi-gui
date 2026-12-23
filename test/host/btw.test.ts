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

/** Wait until the side chat has answered `count` questions. */
function answered(host: TestHost, count: number): Promise<SessionEvent> {
	return side(host, (event) => event.type === "state" && event.patch.side?.exchanges === count);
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
		await answered(host, 1);
		const main = await host.request("session.snapshot", {});
		assert.equal(main.state.activity.running, true, "the main run goes on");
		assert.equal(main.state.side.exchanges, 1);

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
		assert.equal(typeof (usage as { totalTokens: number }).totalTokens, "number");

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
			assert.equal(again.state.side.exchanges, 1);
		} finally {
			await reopened.stop();
		}
	} finally {
		await host.stop();
	}
});

test("a hand-over reaches the main conversation as a follow-up of its run, and the thread starts over", async () => {
	const host = await startHost({ tokensPerSecond: 100, replies: [says("Use a queue."), says(LONG), says("Done.")] });
	try {
		await host.request("session.prompt", { conversation: "side", text: "How would you do it?" });
		await answered(host, 1);
		await host.request("session.prompt", { text: "Start." });
		await host.until((event) => event.type === "agent" && event.event.type === "message_update");

		await host.request("session.sideHandoff", { instructions: "Do it that way." });
		const message =
			"Here is a side conversation I had. Do it that way.\n\nUser: How would you do it?\nAssistant: Use a queue.";
		const { state } = await host.request("session.snapshot", {});
		assert.deepEqual(state.queue.followUp, [message], "it waits for the run going on");
		assert.equal(state.side.exchanges, 0);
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

test("a summary is handed to an idle main conversation as a message that starts a run", async () => {
	const host = await startHost({ replies: [says("Use a queue."), says("A queue was chosen."), says("Done.")] });
	try {
		await host.request("session.prompt", { conversation: "side", text: "How would you do it?" });
		await answered(host, 1);
		await host.request("session.sideHandoff", { summarize: true });
		await host.agent("agent_settled");

		const summary = host.requests()[1];
		assert.match(said(summary), /Summarize the side conversation concisely\./);
		assert.match(said(summary), /No tools are available in this BTW session\./);
		assert.match(said(summary.messages.at(-1) as object), /User: How would you do it\?\\nAssistant: Use a queue\./);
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

		await answered(host, 2);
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

test("stopping an answer gives the waiting questions back and records nothing", async () => {
	const host = await startHost({ tokensPerSecond: 50, replies: [says(LONG), says("Never said.")] });
	try {
		await host.request("session.prompt", { conversation: "side", text: "One?" });
		await side(host, (event) => event.type === "agent" && event.event.type === "message_update");
		await host.request("session.prompt", { conversation: "side", text: "Two?" });
		await host.request("session.abort", { conversation: "side" });

		const back = await side(host, (event) => event.type === "editor");
		assert.deepEqual(back.type === "editor" && [back.op, back.text], ["paste", "Two?"]);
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
		assert.deepEqual(restored.state.side, { mode: "tangent", exchanges: 2, busy: false });
		assert.deepEqual(texts(restored.entries, "user"), ["First?", "Second?"].map(asText));
		const answers = restored.entries.filter(
			(entry) => entry.type === "message" && entry.message.role === "assistant",
		);
		assert.match(JSON.stringify(answers[0]), /Thinking it over\..*First\./);

		await host.request("session.prompt", { conversation: "side", text: "Third?" });
		await answered(host, 3);
		const [request] = host.requests();
		assert.doesNotMatch(said(request), /Build the parser/, "a tangent reads nothing of the main conversation");
		assert.match(said(request), /Continue this thread\..*First\?.*First\..*Second\?.*Second\..*Third\?/);

		await host.request("session.sideReset", {});
		const reset = await host.request("session.snapshot", { conversation: "side" });
		assert.deepEqual(reset.entries, []);
		assert.deepEqual(reset.state.side, { mode: "contextual", exchanges: 0, busy: false });
		const { entries } = await host.request("session.snapshot", {});
		assert.equal((custom(entries, "btw-thread-reset").at(-1) as { mode: string }).mode, "contextual");
		assert.deepEqual(texts(entries, "user"), [asText("Build the parser.")], "the main conversation is as it was");
	} finally {
		await host.stop();
	}
});
