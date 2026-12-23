// When a stored value reaches storage.

import assert from "node:assert/strict";
import { test } from "node:test";
import { stored } from "./stored.ts";

test("a paused value is stored after the pause or when the page is left; the initial one leaves no key", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const kept = new Map<string, string>();
	const onLeave: (() => void)[] = [];
	const browser = {
		localStorage: {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => kept.set(key, value),
			removeItem: (key: string) => kept.delete(key),
		},
		window: { addEventListener: (_: string, left: () => void) => onLeave.push(left), removeEventListener: () => {} },
	};
	for (const [name, value] of Object.entries(browser)) Object.defineProperty(globalThis, name, { value });

	const draft = stored<string[]>("draft", [], (raw) => raw as string[], 300);
	draft.write(["a"]);
	draft.write(["ab"]);
	assert.deepEqual(draft.read(), ["ab"]);
	assert.equal(kept.size, 0);
	t.mock.timers.tick(300);
	assert.equal(kept.get("draft"), '["ab"]');

	draft.write(["abc"]);
	onLeave.at(-1)?.();
	assert.equal(kept.get("draft"), '["abc"]');

	draft.write([]);
	t.mock.timers.tick(300);
	assert.equal(kept.has("draft"), false);
});
