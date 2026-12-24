// Keys as written, read, and matched against presses on a Mac and elsewhere.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isEditingKey } from "./key-dispatch.ts";
import { keyLabel, type Pressed, stepMatches } from "./key-events.ts";
import { parseKey } from "./key-names.ts";

function steps(text: string) {
	const parsed = parseKey(text);
	assert.equal(parsed.kind, "key", text);
	if (parsed.kind !== "key") throw new Error(text);
	return parsed.steps;
}

function press(name: string, code: string, held: Partial<Pressed> = {}): Pressed {
	return { meta: false, ctrl: false, alt: false, shift: false, name, code, ...held };
}

test("mod is Cmd on a Mac and Ctrl elsewhere", () => {
	const [step] = steps("mod+k");
	assert.equal(stepMatches(step, press("k", "KeyK", { meta: true }), true), true);
	assert.equal(stepMatches(step, press("k", "KeyK", { ctrl: true }), true), false);
	assert.equal(stepMatches(step, press("k", "KeyK", { ctrl: true }), false), true);
	assert.equal(stepMatches(step, press("k", "KeyK", { ctrl: true, shift: true }), false), false);
});

test("pi's names for keys are read, modifiers in any order", () => {
	assert.deepEqual(steps("esc")[0].key, { kind: "name", name: "escape" });
	assert.equal(steps("shift+ctrl+return").length, 1);
	assert.deepEqual(steps("shift+ctrl+p"), steps("ctrl+shift+p"));
	assert.equal(parseKey("ctrl+nothing").kind, "invalid");
	assert.equal(parseKey("a b c").kind, "invalid");
});

test("a text field keeps its editing keys where Control is their modifier", () => {
	assert.equal(isEditingKey(press("x", "KeyX", { ctrl: true }), false), true);
	assert.equal(isEditingKey(press("x", "KeyX", { ctrl: true }), true), false);
	assert.equal(isEditingKey(press("x", "KeyX", { ctrl: true, shift: true }), false), false);
	assert.equal(isEditingKey(press("x", "KeyX"), false), false);
	assert.equal(isEditingKey(press("p", "KeyP", { ctrl: true }), false), false);
});

test("a two-step key is two steps, written for people per device", () => {
	const key = steps("mod+; w");
	assert.equal(key.length, 2);
	assert.equal(keyLabel(key, true), "⌘; W");
	assert.equal(keyLabel(key, false), "Ctrl+; W");
	assert.equal(keyLabel(steps("mod+shift+t"), true), "⇧⌘T");
});
