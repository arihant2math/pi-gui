// What a flood leaves waiting for the next frame.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type Applied, OutputPump } from "./output-pump.ts";

test("output beyond what waits for a frame is parsed as it arrives, in order", () => {
	const frames: (() => void)[] = [];
	Object.assign(globalThis, {
		requestAnimationFrame: (frame: () => void) => frames.push(frame),
		cancelAnimationFrame: () => {},
	});
	const applied: Applied[] = [];
	let ready = false;
	let drawn = 0;
	const pump = new OutputPump({ ready: () => ready, apply: (step) => applied.push(step), parsed: () => drawn++ });
	const parsed = () => applied.flatMap((step) => (step.kind === "bytes" ? [...step.bytes] : []));
	const piece = (at: number) => new Uint8Array(50 * 1024).fill(at);

	pump.push({ kind: "bytes", bytes: piece(0) });
	pump.push({ kind: "caughtUp" });
	for (let at = 1; at < 10; at++) pump.push({ kind: "bytes", bytes: piece(at) });
	assert.equal(applied.length, 0, "nothing can be parsed yet");

	ready = true;
	pump.push({ kind: "bytes", bytes: piece(10) });
	assert.equal(parsed().length, 9 * 50 * 1024, "two pieces, under 128 KB, wait");
	assert.equal(applied[1]?.kind, "caughtUp");
	assert.equal(drawn, 0);

	while (frames.length > 0) frames.shift()!();
	assert.deepEqual(parsed(), Array.from({ length: 11 }, (_, at) => [...piece(at)]).flat());
	assert.ok(drawn > 0);
});
