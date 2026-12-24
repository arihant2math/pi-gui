// What is kept of a terminal's output, read back by the emulator the page draws it with.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Ghostty, type VtTerminal } from "../web/terminal/ghostty.ts";
import { KeptOutput } from "./kept-output.ts";

const wasm = new URL("../web/terminal/vendor/ghostty/ghostty-vt.wasm", import.meta.url);
const ghostty = await Ghostty.load(await readFile(wasm));

/** A page's terminal, 40 by 6, that attached after `chunks` were written. */
function attached(...chunks: string[]): { vt: VtTerminal; write: (data: string) => void; rows: () => string[] } {
	const output = new KeptOutput();
	for (const chunk of chunks) output.add(chunk);
	const vt = ghostty.terminal({ cols: 40, rows: 6, scrollback: 100 });
	const write = (data: string) => vt.write(new TextEncoder().encode(data));
	write(output.read());
	const rows = () =>
		vt.frame(true).changed.map(({ cells }) =>
			cells
				.map((cell) => cell.text || " ")
				.join("")
				.trimEnd(),
		);
	return { vt, write, rows };
}

const key = (vt: VtTerminal, code: string, more = {}) =>
	new TextDecoder().decode(vt.encodeKey({ code, key: code, ...more }));

/** 400 KB of frames over the whole screen, in chunks that end anywhere. */
const frames = Array.from({ length: 2000 }, (_, frame) =>
	Array.from({ length: 6 }, (_, y) => `\x1b[${y + 1};1H\x1b[3${y}mrow ${y} frame ${frame} 😀\x1b[0m\x1b[K`).join(""),
)
	.join("")
	.match(/[\s\S]{1,1021}/g)!;
const lastFrame = Array.from({ length: 6 }, (_, y) => `row ${y} frame 1999 😀`);

test("a full-screen program that wrote more than is kept is on its screen, with its modes, and gives the shell's back", (t) => {
	const start = "\x1b[?1049h\x1b[?25l\x1b[?1;1000;1006h\x1b=\x1b[>1u";
	// The switch comes in two chunks.
	const { vt, write, rows } = attached("$ tui\r\n", start.slice(0, 5), start.slice(5), ...frames);
	t.after(() => vt.free());
	assert.deepEqual(
		rows().map((row) => row.replace(/ +😀/, " 😀")),
		lastFrame,
	);
	assert.equal(vt.alternateScreen(), true);
	assert.equal(vt.frame().cursor, undefined, "the cursor is hidden");
	assert.equal(vt.mouseTracking(), true);
	assert.deepEqual(
		[1, 66, 1000, 1006].map((mode) => vt.mode(mode)),
		[true, true, true, true],
	);
	assert.equal(key(vt, "Enter", { shift: true }), "\x1b[13;2u", "Kitty keyboard keys");
	write("\x1b[<u\x1b[?1000l\x1b[?25h\x1b[?1049l$ ");
	assert.deepEqual(rows(), ["$ tui", "$", "", "", "", ""]);
	assert.equal(vt.mouseTracking(), false);
	assert.equal(vt.frame().cursor?.y, 1);
});

test("a full-screen program that quit leaves the shell's screen, and the modes it did not reset", (t) => {
	const { vt, rows } = attached("$ tui\r\n\x1b[?1049h\x1b[?2004h\x1b[?25l", ...frames, "\x1b[?25h\x1b[?1049l$ ");
	t.after(() => vt.free());
	assert.deepEqual(rows(), ["$ tui", "$", "", "", "", ""]);
	assert.equal(vt.mode(2004), true);
	assert.equal(vt.frame().cursor?.y, 1);
});

test("a reset leaves the alternate screen and every mode", (t) => {
	const { vt, rows } = attached("$ tui\r\n\x1b[?1049h\x1b[?1000h", ...frames, "\x1bc$ ");
	t.after(() => vt.free());
	assert.deepEqual(rows(), ["$", "", "", "", "", ""]);
	assert.equal(vt.alternateScreen(), false);
	assert.equal(vt.mouseTracking(), false);
});

test("a cut keeps the last setting of what is cut off, and falls after a whole sequence", () => {
	for (const sequence of ["\x1b[38;2;10;20;30m", "\x1b]8;;http://pi.dev\x07", "\x1b(B", "😀"]) {
		for (let part = 1; part < sequence.length; part++) {
			const output = new KeptOutput();
			output.add(`\x1b[?2004h\x1b[?2004l${sequence}`);
			output.add("x".repeat(256 * 1024 - sequence.length + part));
			assert.match(output.read(), /^\x1b\[\?2004lx+$/, `${JSON.stringify(sequence)}, ${part} cut off`);
		}
	}
});
