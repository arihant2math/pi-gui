// Tokens per second: an answer is measured over its own stream alone, and the page hears of the live rate only a few
// times a second. Nothing here holds the clock to a rate: a busy machine streams as slowly as it likes.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { Speed } from "../../src/protocol/session.ts";
import { calls, says, startHost } from "./harness.ts";

const ANSWER = "The build copies the whole repository before it installs anything. ".repeat(24);

test("an answer's tokens per second are its own stream's, without the time its tools took", async () => {
	const host = await startHost({
		tokensPerSecond: 300,
		replies: [calls("bash", { command: "sleep 1" }), says(ANSWER)],
	});
	try {
		const before = await host.request("session.snapshot", {});
		assert.deepEqual(before.state.speed, { live: undefined, last: undefined });

		const began = performance.now();
		await host.request("session.prompt", { text: "Why is the build slow?" });
		await host.agent("agent_settled");
		const elapsed = (performance.now() - began) / 1000;

		const answers = host.events.flatMap((event) =>
			event.type === "agent" && event.event.type === "message_end" && event.event.message.role === "assistant"
				? [event.event.message as AssistantMessage]
				: [],
		);
		const { output } = answers[1].usage;
		const speeds = host.events.flatMap((event) =>
			event.type === "state" && event.patch.speed ? [event.patch.speed as Speed] : [],
		);
		const { live, last } = speeds.at(-1) as Speed;
		assert.equal(live, undefined, "nothing streams after the run");
		assert.ok(last, "the last answer was measured");
		assert.equal(last.outputTokens, output);
		assert.ok(last.seconds !== undefined, "it streamed long enough for a rate");
		assert.equal(last.tokensPerSecond, output / last.seconds);
		// The run also held the tool's whole second, which is none of the answer's.
		assert.ok(
			last.seconds > 0 && last.seconds <= elapsed - 1,
			`${last.seconds} s of streaming in a run of ${elapsed} s`,
		);
		assert.ok(last.firstTokenMs >= 0, `${last.firstTokenMs} ms to the first token`);

		const lives = speeds.flatMap((speed) => (speed.live === undefined ? [] : [speed.live]));
		assert.ok(lives.length > 0, "the rate was told while the answer streamed");
		assert.ok(lives.length <= last.seconds * 4 + 2, `${lives.length} live rates in ${last.seconds} s`);
		assert.ok(
			lives.every((rate) => rate > 0),
			`${lives}`,
		);
	} finally {
		await host.stop();
	}
});

test("a stopped answer's speed is what it streamed, not what its usage says", async () => {
	const host = await startHost({ tokensPerSecond: 50, replies: [says(ANSWER)] });
	try {
		await host.request("session.prompt", { text: "Why is the build slow?" });
		await host.until(
			(event) => event.type === "state" && (event.patch.speed as Speed | undefined)?.live !== undefined,
		);
		await host.request("session.abort", {});
		await host.agent("agent_settled");

		const { entries, state } = await host.request("session.snapshot", {});
		const answer = entries.at(-1);
		assert.ok(answer?.type === "message" && answer.message.role === "assistant");
		assert.equal(answer.message.stopReason, "aborted");
		const [written] = answer.message.content;
		assert.ok(written.type === "text");
		const { last } = state.speed;
		assert.ok(last?.seconds !== undefined, "the stopped answer was measured");
		// The scripted model's usage is the whole reply's, however little of it was written.
		assert.ok(last.outputTokens < answer.message.usage.output, `${last.outputTokens} tokens of a stopped answer`);
		const words = written.text.match(/\w+/g)?.length ?? 0;
		assert.ok(last.outputTokens >= words, `${last.outputTokens} tokens for ${words} words`);
		assert.equal(last.tokensPerSecond, last.outputTokens / last.seconds);
	} finally {
		await host.stop();
	}
});

test("an answer without a rate doesn't leave the figures of the one before it", async () => {
	const host = await startHost({
		tokensPerSecond: 100,
		// The second comes in one piece, the third streams nothing.
		replies: [
			says(ANSWER.slice(0, 200)),
			says("Hi."),
			{ content: [], stopReason: "error", errorMessage: "Refused." },
		],
	});
	const speedAfter = async (text: string) => {
		await host.request("session.prompt", { text });
		await host.agent("agent_settled");
		return (await host.request("session.snapshot", {})).state.speed;
	};
	try {
		const long = await speedAfter("Why is the build slow?");
		assert.ok(long.last?.tokensPerSecond, "the long answer was measured");

		const { live, last } = await speedAfter("Say hi.");
		assert.equal(live, undefined);
		assert.ok(last, "the short answer has figures of its own");
		assert.equal(last.tokensPerSecond, undefined);
		assert.equal(last.seconds, undefined);
		assert.ok(last.outputTokens > 0 && last.outputTokens < 5, `${last.outputTokens} tokens for "Hi."`);

		assert.deepEqual(await speedAfter("And now?"), { live: undefined, last: undefined });
	} finally {
		await host.stop();
	}
});
