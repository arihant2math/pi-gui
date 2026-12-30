import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Reveals } from "./reveals.ts";

/** Sets what the system says about reduced motion. */
function reduceMotion(matches: boolean): void {
	globalThis.matchMedia = (() => ({ matches })) as unknown as typeof matchMedia;
}

// A page with nothing kept on it: the person asked it for no less motion (app/appearance.ts).
Object.defineProperty(globalThis, "window", { value: new EventTarget() });

const { matchMedia: original } = globalThis;
afterEach(() => {
	globalThis.matchMedia = original;
});

test("a text that arrives is written in from its start", () => {
	reduceMotion(false);
	const reveal = new Reveals(new Set()).of("a:1");
	assert.equal(reveal.handle.revealing, true);
	assert.equal(reveal.from, "start");
});

test("with reduced motion a text that arrives shows at once", () => {
	reduceMotion(true);
	assert.equal(new Reveals(new Set(["a:1"])).of("a:1").handle.revealing, false);
	assert.equal(new Reveals(new Set()).of("a:1").handle.revealing, false);
});
