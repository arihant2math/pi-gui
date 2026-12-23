// The bindings over the vendored libghostty-vt (after Pi Roam's plugins/terminals/test/ghostty.test.ts): a frame's
// cells, what the terminal answers a program, and the bytes its keys send in the program's modes.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { BOLD, type Cell, Ghostty, INVERSE, type VtTerminal } from "./ghostty.ts";

const ghostty = await Ghostty.load(await readFile(new URL("./vendor/ghostty/ghostty-vt.wasm", import.meta.url)));
const bytes = (text: string) => new TextEncoder().encode(text);
const text = (encoded: Uint8Array | undefined) =>
	encoded === undefined ? undefined : new TextDecoder().decode(encoded);

/** A 20 by 5 terminal that took `output`; its answers to the program land in `replies`. */
function terminal(output: string, replies: string[] = []): VtTerminal {
	const vt = ghostty.terminal({
		cols: 20,
		rows: 5,
		scrollback: 100,
		onReply: (reply) => replies.push(new TextDecoder().decode(reply)),
	});
	vt.write(bytes(output));
	return vt;
}

const plain = (character: string): Cell => ({ text: character, width: 1, fg: -1, bg: -1, flags: 0 });

test("a frame reads each cell's text, width, colours and styles, and then only the rows that changed", (t) => {
	const vt = terminal("a\x1b[1;38;2;1;2;3mb\x1b[0m\x1b[7;48;2;4;5;6mc\x1b[0m中e");
	t.after(() => vt.free());
	const [row] = vt.frame(true).changed;
	assert.deepEqual(row?.cells.slice(0, 6), [
		plain("a"),
		{ text: "b", width: 1, fg: 0x010203, bg: -1, flags: BOLD },
		{ text: "c", width: 1, fg: -1, bg: 0x040506, flags: INVERSE },
		{ text: "中", width: 2, fg: -1, bg: -1, flags: 0 },
		{ text: "", width: 0, fg: -1, bg: -1, flags: 0 },
		plain("e"),
	]);
	assert.equal(vt.frame().changed.length, 0, "nothing changed since");
	// The cursor stays on the row written to: a cursor moving away changes its row too.
	vt.write(bytes("\x1b[3;1H"));
	vt.frame();
	vt.write(bytes("third\x1b[3;1H"));
	assert.deepEqual(
		vt.frame().changed.map(({ y }) => y),
		[2],
	);
});

test("the terminal answers what a program asks, and follows it onto the alternate screen", (t) => {
	const replies: string[] = [];
	const vt = terminal("ab\x1b[6n", replies);
	t.after(() => vt.free());
	assert.deepEqual(replies, ["\x1b[1;3R"], "the cursor's place");
	assert.equal(vt.alternateScreen(), false);
	vt.write(bytes("\x1b[?1049h"));
	assert.equal(vt.alternateScreen(), true);
});

test("keys are encoded in the program's modes", (t) => {
	const vt = terminal("");
	t.after(() => vt.free());
	assert.equal(text(vt.encodeKey({ code: "KeyC", key: "c", ctrl: true })), "\x03");
	assert.equal(text(vt.encodeKey({ code: "ArrowUp", key: "ArrowUp" })), "\x1b[A");
	assert.equal(text(vt.encodeKey({ code: "KeyB", key: "b", alt: true })), "\x1bb");
	assert.equal(text(vt.encodeKey({ code: "F5", key: "F5" })), "\x1b[15~");
	vt.write(bytes("\x1b[?1h"));
	assert.equal(text(vt.encodeKey({ code: "ArrowUp", key: "ArrowUp" })), "\x1bOA", "application cursor keys");
	assert.equal(text(vt.encodePaste("ls\n")), "ls\r", "a plain paste");
	vt.write(bytes("\x1b[?2004h"));
	assert.equal(text(vt.encodePaste("ls")), "\x1b[200~ls\x1b[201~", "a bracketed one");
});
