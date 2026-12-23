// Tokens per second: an answer streamed at a known rate is measured at that rate, alone, and the page hears of the
// live rate only a few times a second.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { Speed } from "../../src/protocol/session.ts";
import { calls, says, startHost } from "./harness.ts";

const RATE = 300;
const ANSWER = "The build copies the whole repository before it installs anything. ".repeat(24);

test("an answer's tokens per second are its own stream's, without the time its tools took", async () => {
	const host = await startHost({
		tokensPerSecond: RATE,
		replies: [calls("bash", { command: "sleep 1" }), says(ANSWER)],
	});
	try {
		const before = await host.request("session.snapshot", {});
		assert.deepEqual(before.state.speed, { live: undefined, last: undefined });

		await host.request("session.prompt", { text: "Why is the build slow?" });
		await host.agent("agent_settled");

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
		assert.ok(Math.abs(last.tokensPerSecond - RATE) < RATE * 0.15, `${last.tokensPerSecond} tokens per second`);
		assert.ok(
			Math.abs(last.seconds - output / RATE) < 0.3,
			`${last.seconds} s of streaming, the tool's second apart`,
		);
		assert.ok(last.firstTokenMs >= 0 && last.firstTokenMs < 500, `${last.firstTokenMs} ms to the first token`);

		const lives = speeds.flatMap((speed) => (speed.live === undefined ? [] : [speed.live]));
		assert.ok(lives.length > 0, "the rate was told while the answer streamed");
		assert.ok(lives.length <= last.seconds * 4 + 2, `${lives.length} live rates in ${last.seconds} s`);
		assert.ok(
			lives.every((rate) => rate > RATE / 3 && rate < RATE * 3),
			`${lives}`,
		);
	} finally {
		await host.stop();
	}
});
