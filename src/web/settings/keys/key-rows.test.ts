// The Keyboard shortcuts section's rows: keys in effect, groups, and what a search by title or by a key shows.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pressed } from "../../commands/key-events.ts";
import { keyText, parseKey } from "../../commands/key-names.ts";
import { areaOf } from "./areas.ts";
import { keyGroups, searchedGroups } from "./key-rows.ts";
import { browserKeeps } from "./reserved.ts";

const commands = [
	{ id: "app.session.new", title: "New session" },
	{ id: "app.model.cycleForward", title: "Next model", keys: ["ctrl+p"] },
	{ id: "tui.input.newLine", title: "New line", keys: ["shift+enter", "ctrl+j"] },
	{ id: "panes.zoom", title: "Zoom pane", keys: ["mod+; z"] },
	{ id: "made-up-later", title: "Something new" },
];

const piKeys = { "app.session.new": ["ctrl+t"], "app.model.cycleForward": [], "tui.editor.undo": ["ctrl+-"] };

function press(name: string, code: string, held: Partial<Pressed> = {}): Pressed {
	return { meta: false, ctrl: false, alt: false, shift: false, name, code, ...held };
}

function keysOf(groups: ReturnType<typeof keyGroups>, id: string): string[] | undefined {
	return groups
		.flatMap((group) => group.rows)
		.find((row) => row.id === id)
		?.keys.map(keyText);
}

test("pi's keys replace a command's own, an empty list unbinds it, and every command is listed", () => {
	const groups = keyGroups(commands, piKeys, undefined, true);
	assert.deepEqual(keysOf(groups, "app.session.new"), ["ctrl+t"]);
	assert.deepEqual(keysOf(groups, "app.model.cycleForward"), []);
	assert.deepEqual(keysOf(groups, "tui.input.newLine"), ["shift+enter", "ctrl+j"]);
	assert.deepEqual(keysOf(groups, "panes.zoom"), ["mod+; z"]);
	assert.deepEqual(
		groups.map((group) => group.area),
		["sessions", "messages", "writing", "models", "panes", "general"],
	);
});

test("off a Mac Control+C is Copy, no key of Clear message, and its other keys are", () => {
	const clear = (keys: string[], apple: boolean) =>
		keysOf(
			keyGroups([{ id: "app.clear", title: "Clear message" }], { "app.clear": keys }, undefined, apple),
			"app.clear",
		);
	assert.deepEqual(clear(["ctrl+c"], false), []);
	assert.deepEqual(clear(["ctrl+c", "alt+c", "ctrl+shift+c"], false), ["alt+c", "ctrl+shift+c"]);
	assert.deepEqual(clear(["ctrl+c"], true), ["ctrl+c"]);
});

test("an id no area claims is in General, and extension keys show only with a session", () => {
	assert.equal(areaOf("made-up-later"), "general");
	assert.equal(areaOf("app.thinking.toggle"), "transcript");
	assert.equal(areaOf("app.thinking.cycle"), "models");
	assert.equal(areaOf("rename-session"), "sessions");
	assert.equal(areaOf("scoped-models"), "models");
	const groups = keyGroups(
		commands,
		{},
		[
			{ key: "ctrl+shift+e", description: "Explain the selection" },
			{ key: "not a key", description: undefined },
		],
		true,
	);
	assert.equal(groups.at(-1)?.area, "extensions");
	assert.deepEqual(
		groups.at(-1)?.rows.map((row) => row.title),
		["Explain the selection", "Extension shortcut"],
	);
	assert.deepEqual(keysOf(groups, "extension ctrl+shift+e"), ["ctrl+shift+e"]);
	assert.deepEqual(keysOf(groups, "extension not a key"), []);
	assert.equal(keyGroups(commands, {}, undefined, true).at(-1)?.area, "general");
});

test("a search by title takes every word, in any case", () => {
	const groups = keyGroups(commands, piKeys, undefined, true);
	const found = (text: string) =>
		searchedGroups(groups, { kind: "text", text }, true).flatMap((group) => group.rows.map((row) => row.id));
	assert.deepEqual(found("new ses"), ["app.session.new"]);
	assert.deepEqual(found("NEW"), ["app.session.new", "tui.input.newLine", "made-up-later"]);
	assert.deepEqual(found("nothing like it"), []);
	assert.equal(found("").length, groups.flatMap((group) => group.rows).length);
});

test("a search by a key shows the commands on that press, and those it begins", () => {
	const groups = keyGroups(commands, piKeys, undefined, true);
	const found = (pressed: Pressed | undefined, apple: boolean) =>
		searchedGroups(groups, { kind: "press", pressed }, apple).flatMap((group) => group.rows.map((row) => row.id));
	assert.deepEqual(found(press("t", "KeyT", { ctrl: true }), true), ["app.session.new"]);
	assert.deepEqual(found(press("j", "KeyJ", { ctrl: true }), false), ["tui.input.newLine"]);
	assert.deepEqual(found(press(";", "Semicolon", { meta: true }), true), ["panes.zoom"]);
	assert.deepEqual(found(press(";", "Semicolon", { ctrl: true }), true), []);
	assert.deepEqual(found(press("z", "KeyZ"), true), []);
	assert.equal(found(undefined, true).length, groups.flatMap((group) => group.rows).length);
});

test("a browser keeps Ctrl+T off a Mac and Cmd+T on one", () => {
	const keeps = (text: string, apple: boolean) => {
		const key = parseKey(text);
		return key.kind === "key" && browserKeeps(key.steps, apple);
	};
	assert.equal(keeps("ctrl+t", false), true);
	assert.equal(keeps("ctrl+t", true), false);
	assert.equal(keeps("mod+t", true), true);
	assert.equal(keeps("mod+k mod+w", false), true);
	assert.equal(keeps("ctrl+p", false), false);
});
