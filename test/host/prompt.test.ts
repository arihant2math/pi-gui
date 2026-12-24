// A prompt from start to finish: the events a page gets, in order, and what they add up to.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { readSnapshot } from "../../src/host/snapshot.ts";
import type { ConversationId, SessionEvent } from "../../src/protocol/session.ts";
import { calls, messagesOf, replay, says, startHost } from "./harness.ts";

/** The agent events among `events`, by type, without the deltas of streaming. */
function agentTypes(events: SessionEvent[]): string[] {
	return events.flatMap((event) =>
		event.type === "agent" && event.event.type !== "message_update" ? [event.event.type] : [],
	);
}

test("a prompt streams in order and the events build what the snapshot holds", async () => {
	const host = await startHost({
		replies: [
			{
				content: [
					{ type: "thinking", thinking: "Hm." },
					{ type: "text", text: "Hello there." },
				],
			},
		],
	});
	try {
		const before = await host.request("session.snapshot", {});
		assert.equal(before.live, true);
		assert.equal(before.file, undefined, "pi writes the file with the first message");
		assert.deepEqual(
			before.entries.filter((entry) => entry.type === "message"),
			[],
		);
		assert.equal(before.state.model?.id, "faux-1");
		assert.equal(before.state.activity.running, false);

		assert.deepEqual(await host.request("session.prompt", { text: "Hi" }), { disposition: "started" });
		await host.agent("agent_settled");

		const seqs = host.events.map((event) => event.seq);
		assert.deepEqual(
			seqs,
			seqs.map((_, i) => seqs[0] + i),
			"seq rises by one",
		);
		assert.deepEqual(
			agentTypes(host.events).filter((type) => type !== "entry_appended"),
			[
				"agent_start",
				"turn_start",
				"message_start",
				"message_end",
				"message_start",
				"message_end",
				"message_start",
				"message_end",
				"turn_end",
				"agent_end",
				"agent_settled",
			],
			"system, user and assistant messages inside one turn",
		);
		const repeated = host.events.flatMap((event): unknown[] => {
			if (event.type !== "agent") return [];
			const { event: agent } = event;
			if (agent.type === "turn_end" || agent.type === "agent_end") return [agent];
			return agent.type === "message_end" && agent.message.role !== "assistant" ? [agent.message] : [];
		});
		assert.deepEqual(
			repeated,
			[{ role: "system" }, { role: "user" }, { type: "turn_end" }, { type: "agent_end", willRetry: false }],
			"no event repeats a message the page gets as an entry",
		);
		const deltas = host.events.flatMap((event) =>
			event.type === "agent" && event.event.type === "message_update" ? [event.event.assistantMessageEvent] : [],
		);
		assert.ok(deltas.some((delta) => delta.type === "thinking_delta"));
		assert.ok(
			deltas.every((delta) => !("partial" in delta)),
			"a delta does not carry the message so far",
		);
		assert.equal(
			deltas.flatMap((delta) => (delta.type === "text_delta" ? [delta.delta] : [])).join(""),
			"Hello there.",
		);

		const after = await host.request("session.snapshot", {});
		assert.deepEqual(replay(before, host.events), { entries: after.entries, leafId: after.leafId });
		assert.equal(after.state.stats.userMessages, 1);
		assert.equal(after.state.stats.assistantMessages, 1);
		assert.equal(after.state.activity.running, false);
		assert.equal((await messagesOf(host, "assistant")).at(-1)?.text, "Hello there.");

		assert.ok(after.file && existsSync(after.file));
		const read = await readSnapshot(after.file);
		assert.equal(read.live, false);
		assert.deepEqual(read.entries, after.entries);
		assert.equal(read.leafId, after.leafId);
		const { contextUsage: _knownOnlyLive, ...counted } = after.state.stats;
		assert.deepEqual(read.state.stats, counted);

		assert.deepEqual(
			host.summaries.map((summary) => summary.status),
			["idle", "working", "working", "idle"],
			"idle at the start, working through the run (the file appears meanwhile), idle again",
		);
		assert.equal(host.summaries[2].file, after.file);
		assert.equal(host.summaries[2].firstMessage, "Hi");
	} finally {
		await host.stop();
	}
});

test("a tool call runs and its result joins the transcript", async () => {
	const host = await startHost({ replies: [calls("bash", { command: "echo from-the-tool" }), says("Done.")] });
	try {
		await host.request("session.prompt", { text: "Run it" });
		const started = await host.agent("tool_execution_start");
		assert.deepEqual([started.toolName, started.args], ["bash", { command: "echo from-the-tool" }]);
		const ended = await host.agent("tool_execution_end");
		assert.equal(ended.isError, false);
		assert.match(JSON.stringify(ended.result), /from-the-tool/);
		await host.agent("agent_settled");

		const { entries, state } = await host.request("session.snapshot", {});
		const roles = entries.flatMap((entry) => (entry.type === "message" ? [entry.message.role] : []));
		assert.deepEqual(roles, ["system", "user", "assistant", "toolResult", "assistant"]);
		assert.equal(state.stats.toolCalls, 1);
		assert.ok(state.tools.some((tool) => tool.name === "bash" && tool.active));
	} finally {
		await host.stop();
	}
});

test("a snapshot taken during a tool call holds the call and what it has so far", async () => {
	const command = "echo early; sleep 1; echo late";
	const host = await startHost({ replies: [calls("bash", { command }), says("Done.")] });
	try {
		await host.request("session.prompt", { text: "Run it" });
		await host.until(
			(event) =>
				event.type === "agent" &&
				event.event.type === "tool_execution_update" &&
				JSON.stringify(event.event.partialResult).includes("early"),
		);
		const during = await host.request("session.snapshot", {});
		assert.equal(during.toolCalls.length, 1);
		const [call] = during.toolCalls;
		assert.deepEqual(
			[call.toolCallId, call.toolName, call.args, call.parentToolCallId],
			["call-bash", "bash", { command }, undefined],
		);
		assert.match(JSON.stringify(call.partialResult), /early/);
		assert.ok(call.startedAt <= Date.now());

		await host.agent("tool_execution_end");
		assert.deepEqual((await host.request("session.snapshot", {})).toolCalls, []);
		await host.agent("agent_settled");
	} finally {
		await host.stop();
	}
});

test("a snapshot taken while a call is written holds its text so far, in every conversation", async () => {
	const args = { path: "list.txt", content: "one line of the list\n".repeat(12) };
	const written = JSON.stringify(args);
	const host = await startHost({
		tokensPerSecond: 60,
		replies: [
			calls("write", args),
			says("Done."),
			calls("write", args),
			says("Done."),
			calls("agent", { description: "Write", prompt: "Write it" }),
			says("Done."),
		],
		subagents: { "Write it": [calls("write", args), says("Done.")] },
	});
	/** What came of the call's text by the event `last`, from the snapshot's text on when there is one. */
	const textOf = (events: SessionEvent[], from: number, text = "") =>
		events.reduce((sum, event) => {
			if (event.seq <= from || event.type !== "agent" || event.event.type !== "message_update") return sum;
			const delta = event.event.assistantMessageEvent;
			return delta.type === "toolcall_delta" ? sum + delta.delta : sum;
		}, text);
	const joinDuring = async (events: () => SessionEvent[], conversation: ConversationId) => {
		while (textOf(events(), 0).length < 40) await new Promise((resolve) => setTimeout(resolve, 5));
		const { seq, streaming, streamingArgs } = await host.request("session.snapshot", { conversation });
		assert.equal(streaming?.content[0].type, "toolCall");
		const text = streamingArgs?.[0] ?? "";
		assert.ok(text.length >= 40 && text.length < written.length && written.startsWith(text), text);
		const over = (event: SessionEvent) => event.type === "agent" && event.event.type === "tool_execution_start";
		while (!events().some(over)) await new Promise((resolve) => setTimeout(resolve, 5));
		assert.equal(textOf(events(), seq, text), written, "the events go on where the snapshot's text ends");
		const after = await host.request("session.snapshot", { conversation });
		assert.equal(after.streamingArgs, undefined);
	};
	try {
		await host.request("session.prompt", { text: "Write it" });
		await joinDuring(() => host.events, "main");
		await host.agent("agent_settled");

		const others = (conversation: string) => host.others.filter((event) => event.conversation === conversation);
		await host.request("session.prompt", { conversation: "side", text: "Write it" });
		await joinDuring(() => others("side"), "side");
		while (!others("side").some((event) => event.type === "state" && event.patch.side?.busy === false))
			await new Promise((resolve) => setTimeout(resolve, 5));

		await host.request("session.prompt", { text: "Have it written" });
		while (!host.others.some((event) => event.conversation.startsWith("agent:")))
			await new Promise((resolve) => setTimeout(resolve, 5));
		const agent = host.others.findLast((event) => event.conversation.startsWith("agent:"))!.conversation;
		await joinDuring(() => others(agent), agent);
		await host.agent("agent_settled");
	} finally {
		await host.stop();
	}
});
