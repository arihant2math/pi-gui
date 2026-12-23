import assert from "node:assert/strict";
import { test } from "node:test";
import { playsNow } from "./plays.ts";

test("the intro plays once per window, and not where nothing is kept", () => {
	const kept = new Map<string, string>();
	const window = () => ({ getItem: (key: string) => kept.get(key) ?? null, setItem: kept.set.bind(kept) });
	assert.equal(playsNow(window), true, "the first load");
	assert.equal(playsNow(window), false, "a reload");
	assert.equal(
		playsNow(() => {
			throw new Error("storage is off");
		}),
		false,
	);
});
