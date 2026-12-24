import assert from "node:assert/strict";
import { test } from "node:test";
import { boxLines } from "./box-lines.ts";

const CELL = { width: 7.87, height: 20 };

/** The cell `text` is drawn in as rows of pixels, `#` where a line is, cut to 7 by 20 pixels. */
function drawn(text: string): string[] {
	const rects = boxLines(text, CELL)?.rects ?? [];
	return Array.from({ length: 20 }, (_, y) =>
		Array.from({ length: 7 }, (_, x) =>
			rects.some((rect) => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom) ? "#" : ".",
		).join(""),
	);
}

test("vertical lines run from the top of the cell to its bottom, at the same place in each character", () => {
	assert.deepEqual(new Set(drawn("│")), new Set(["...#..."]));
	assert.deepEqual(new Set(drawn("┃")), new Set(["..###.."]));
	assert.deepEqual(new Set(drawn("║")), new Set(["..#.#.."]));
	for (const text of "├┤┬┼┌┐╭╮") assert.equal(drawn(text).at(-1), "...#...", text);
	for (const text of "├┤┴┼└┘╰╯") assert.equal(drawn(text)[0], "...#...", text);
	for (const text of "╠╣╦╬╔╗") assert.equal(drawn(text).at(-1), "..#.#..", text);
	for (const text of "┣┫┻╋┗┛") assert.equal(drawn(text)[0], "..###..", text);
});

test("arms join in the middle, around the gap of a double line", () => {
	const middle = (text: string) => drawn(text).slice(7, 12);
	assert.deepEqual(middle("┌"), [".......", ".......", "...####", "...#...", "...#..."]);
	assert.deepEqual(middle("┏"), [".......", "..#####", "..#####", "..#####", "..###.."]);
	assert.deepEqual(middle("╔"), [".......", "..#####", "..#....", "..#.###", "..#.#.."]);
	assert.deepEqual(middle("╬"), ["..#.#..", "###.###", ".......", "###.###", "..#.#.."]);
	assert.deepEqual(middle("╟"), ["..#.#..", "..#.#..", "..#.###", "..#.#..", "..#.#.."]);
	assert.deepEqual(middle("╤"), [".......", "#######", ".......", "#######", "...#..."]);
});

test("a rounded corner's quarter circle begins where its arms end", () => {
	assert.deepEqual(boxLines("╭", CELL), {
		rects: [
			{ left: 7, top: 9, right: 9, bottom: 10 },
			{ left: 3, top: 13, right: 4, bottom: 21 },
		],
		arc: { square: { left: 3, top: 9, right: 7, bottom: 13 }, centre: [4, 4], thickness: 1 },
	});
});

test("dashed lines, diagonals and other characters stay the font's", () => {
	for (const text of ["┆", "╱", "█", "a", ""]) assert.equal(boxLines(text, CELL), undefined, text);
});
