// The Kernel pane's feed between a terminal's two acts: what the kernel shows after the replay was answered and
// before the terminal subscribed is drawn once, in order.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEvent } from "../../protocol/session.ts";
import { fakeServer } from "../fixtures/fake-server.ts";
import { kernelFeed } from "./kernel-feed.ts";

function output(at: number, data: string): SessionEvent {
	return { conversation: "main", seq: 1, type: "kernel_output", at, data };
}

test("output around the replay is drawn once, and only the session's own kernel's", async () => {
	const server = fakeServer({ "session.kernelReplay": () => ({ data: "one two ", end: 8 }) });
	const shown: boolean[] = [];
	const feed = kernelFeed(
		server,
		"s",
		(any) => shown.push(any),
		() => {},
	);
	const replay = feed.replay();
	// In the replay already, though its event comes after the call went out.
	server.push("session.event", output(4, "two "), "s");
	// Half in the replay, half after it.
	server.push("session.event", output(6, "o three "), "s");
	server.push("session.event", output(0, "another session's"), "other");
	server.push("session.event", { ...output(0, "a subagent's kernel"), conversation: "agent:1" }, "s");
	let drawn = await replay;
	server.push("session.event", output(14, "four "), "s");
	const stop = feed.subscribe((data) => {
		drawn += data;
	});
	server.push("session.event", output(19, "five"), "s");
	stop();
	server.push("session.event", output(23, " six"), "s");
	assert.equal(drawn, "one two three four five");
	assert.deepEqual(shown, [true, true, true, true]);
});
