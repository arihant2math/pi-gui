// Messages sent during a run: they wait in pi's queue, and stopping the run gives them back instead of sending them.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEntry } from "../../src/protocol/session.ts";
import { says, startHost } from "./harness.ts";

const LONG = "word ".repeat(60);

function userTexts(entries: SessionEntry[]): string[] {
	return entries.flatMap((entry) =>
		entry.type === "message" && entry.message.role === "user" ? [JSON.stringify(entry.message.content)] : [],
	);
}

test("a steering message and a follow-up wait in the queue and are delivered in turn", async () => {
	const host = await startHost({ tokensPerSecond: 150, replies: [says(LONG), says("Steered."), says("Followed.")] });
	try {
		await host.request("session.prompt", { text: "first" });
		await host.until((event) => event.type === "agent" && event.event.type === "message_update");
		assert.deepEqual(await host.request("session.prompt", { text: "steer", behavior: "steer" }), {
			disposition: "queued",
		});
		assert.deepEqual(await host.request("session.prompt", { text: "follow", behavior: "followUp" }), {
			disposition: "queued",
		});
		const queued = await host.until((event) => event.type === "state" && event.patch.queue?.followUp.length === 1);
		assert.deepEqual(queued.type === "state" && queued.patch.queue, { steering: ["steer"], followUp: ["follow"] });

		await host.agent("agent_settled");
		const { entries, state } = await host.request("session.snapshot", {});
		assert.deepEqual(state.queue, { steering: [], followUp: [] });
		const texts = userTexts(entries);
		assert.equal(texts.length, 3);
		assert.match(texts[1], /steer/);
		assert.match(texts[2], /follow/);
	} finally {
		await host.stop();
	}
});

test("stopping a run returns the queue and sends none of it", async () => {
	const host = await startHost({ tokensPerSecond: 50, replies: [says(LONG), says("Never said.")] });
	try {
		await host.request("session.prompt", { text: "first" });
		await host.until((event) => event.type === "agent" && event.event.type === "message_update");
		await host.request("session.prompt", { text: "queued", behavior: "followUp" });

		assert.deepEqual(await host.request("session.abort", {}), { steering: [], followUp: ["queued"] });
		assert.equal((await host.agent("agent_settled")).aborted, true);

		const { entries, state } = await host.request("session.snapshot", {});
		assert.equal(state.activity.running, false);
		assert.equal(userTexts(entries).length, 1, "the queued message was not sent");
		const last = entries.at(-1);
		assert.ok(last?.type === "message" && last.message.role === "assistant");
		assert.equal(last.message.stopReason, "aborted");
		assert.equal(host.summaries.at(-1)?.status, "idle", "a stopped run has not failed");
	} finally {
		await host.stop();
	}
});

// One transparent pixel.
const PIXEL = {
	mimeType: "image/png",
	data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
};

test("one queued message is taken out, and the others stay as they were, pictures included", async () => {
	const host = await startHost({ tokensPerSecond: 150, replies: [says(LONG), says("Seen."), says("Never said.")] });
	try {
		await host.request("session.prompt", { text: "first" });
		await host.until((event) => event.type === "agent" && event.event.type === "message_update");
		await host.request("session.prompt", { text: "look", images: [PIXEL], behavior: "followUp" });
		await host.request("session.prompt", { text: "never mind", behavior: "followUp" });

		// The place it had when the page drew it is taken by another since: it is found by its text.
		const removed = await host.request("session.removeQueued", { kind: "followUp", index: 0, text: "never mind" });
		assert.deepEqual(removed, { text: "never mind" });
		assert.deepEqual((await host.request("session.snapshot", {})).state.queue, { steering: [], followUp: ["look"] });
		await assert.rejects(
			host.request("session.removeQueued", { kind: "followUp", index: 1, text: "never mind" }),
			/no longer queued/,
		);

		await host.agent("agent_settled");
		const texts = userTexts((await host.request("session.snapshot", {})).entries);
		assert.equal(texts.length, 2, "what was taken out was not sent");
		assert.match(texts[1], /"look".*"type":"image"/);
	} finally {
		await host.stop();
	}
});
