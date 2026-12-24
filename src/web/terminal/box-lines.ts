// The lines a box-drawing character (U+2500 to U+257F) is made of, as rectangles of its cell: a font's glyphs are as
// high as its type, not as the row, so a frame drawn with them has a gap between every two rows.
//
// A character is up to four arms, from its cell's edges to the middle. In the middle each axis has a band of three
// units: a light line is the band's middle unit, a heavy one all three, a double one the outer two. Every size is a
// whole number of pixels, so a line is as sharp and as thick in every cell.
//
// The dashed lines and the diagonals are not here: they stay the font's.

import type { CellSize } from "./screen.ts";

/** A rectangle in pixels from its cell's top left corner; one that meets the right or bottom edge goes past it. */
export type Rect = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };

/** A character's lines, and for a rounded corner the square its quarter circle fills, around `centre`. */
export type BoxLines = {
	readonly rects: readonly Rect[];
	readonly arc?: { readonly square: Rect; readonly centre: readonly [number, number]; readonly thickness: number };
};

const LIGHT = 1;
const HEAVY = 2;
const DOUBLE = 3;

/** Each character with its arms up, right, down and left: 0 none, 1 light, 2 heavy, 3 double. */
const ARMS: ReadonlyMap<string, readonly number[]> = new Map(
	`─0101 ━0202 │1010 ┃2020 ┌0110 ┍0210 ┎0120 ┏0220 ┐0011 ┑0012 ┒0021 ┓0022 └1100 ┕1200 ┖2100 ┗2200
	┘1001 ┙1002 ┚2001 ┛2002 ├1110 ┝1210 ┞2110 ┟1120 ┠2120 ┡2210 ┢1220 ┣2220 ┤1011 ┥1012 ┦2011 ┧1021
	┨2021 ┩2012 ┪1022 ┫2022 ┬0111 ┭0112 ┮0211 ┯0212 ┰0121 ┱0122 ┲0221 ┳0222 ┴1101 ┵1102 ┶1201 ┷1202
	┸2101 ┹2102 ┺2201 ┻2202 ┼1111 ┽1112 ┾1211 ┿1212 ╀2111 ╁1121 ╂2121 ╃2112 ╄2211 ╅1122 ╆1221 ╇2212
	╈1222 ╉2122 ╊2221 ╋2222 ═0303 ║3030 ╒0310 ╓0130 ╔0330 ╕0013 ╖0031 ╗0033 ╘1300 ╙3100 ╚3300 ╛1003
	╜3001 ╝3003 ╞1310 ╟3130 ╠3330 ╡1013 ╢3031 ╣3033 ╤0313 ╥0131 ╦0333 ╧1303 ╨3101 ╩3303 ╪1313 ╫3131
	╬3333 ╭0110 ╮0011 ╯1001 ╰1100 ╴0001 ╵1000 ╶0100 ╷0010 ╸0002 ╹2000 ╺0200 ╻0020 ╼0201 ╽1020 ╾0102
	╿2010`
		.split(/\s+/)
		.map((entry) => [entry.slice(0, 1), [...entry.slice(1)].map(Number)]),
);

/** The units of its band each kind of line covers, by kind. */
const BANDS: readonly (readonly (readonly [number, number])[])[] = [
	[],
	[[1, 2]],
	[[0, 3]],
	[
		[0, 1],
		[2, 3],
	],
];

/** The lines of `text` in a cell of size `cell`; undefined for a character that is left to the font. */
export function boxLines(text: string, cell: CellSize): BoxLines | undefined {
	const arms = ARMS.get(text);
	if (arms === undefined) return undefined;
	const [up = 0, right = 0, down = 0, left = 0] = arms;
	const unit = Math.max(1, Math.round(cell.height / 20));
	// Where the bands begin: of the vertical lines, and of the horizontal ones.
	const x = Math.floor((cell.width - 3 * unit) / 2);
	const y = Math.floor((cell.height - 3 * unit) / 2);
	// A rounded corner's quarter circle spans half the cell's width; its arms begin where it ends.
	const rounded = "╭╮╯╰".includes(text);
	const radius = x + 2 * unit;
	const rects: Rect[] = [];
	for (const [side, kind] of arms.entries()) {
		const vertical = side % 2 === 0;
		const [before, after] = vertical ? [left, right] : [up, down];
		const [along, across, length] = vertical ? [y, x, cell.height] : [x, y, cell.width];
		for (const [from, to] of BANDS[kind] ?? []) {
			const units = rounded ? 2 - radius / unit : reach(kind, from, before, after, arms[(side + 2) % 4] !== 0);
			// Up and left come from the cell's near edge, right and down go to its far one.
			const [start, end] =
				side === 0 || side === 3 ? [0, along + units * unit] : [along + (3 - units) * unit, Math.ceil(length) + 1];
			const [low, high] = [across + from * unit, across + to * unit];
			rects.push(
				vertical
					? { left: low, top: start, right: high, bottom: end }
					: { left: start, top: low, right: end, bottom: high },
			);
		}
	}
	if (!rounded) return { rects };
	const square = {
		left: right ? x + unit : 0,
		top: down ? y + unit : y + 2 * unit - radius,
		right: right ? x + unit + radius : radius,
		bottom: down ? y + unit + radius : y + 2 * unit,
	};
	const centre = [right ? radius : 0, down ? radius : 0] as const;
	return { rects, arc: { square, centre, thickness: unit } };
}

/**
 * How many units of the middle an arm's line of `kind` covers, counted from the arm's own side, so that it joins the
 * arms across it, `before` (up or left) and `after` (down or right), without filling a double line's gap. `from` is
 * the line's first unit in its own band; `through`: the arm goes on on the other side.
 */
function reach(kind: number, from: number, before: number, after: number, through: boolean): number {
	const across = Math.max(before, after);
	if (across <= LIGHT) return 2;
	if (across === HEAVY) return 3;
	// Of two double lines, the inner ones meet at the corner between them and the outer ones go around it.
	if (kind === DOUBLE) return (from === 0 ? before : after) ? 1 : 3;
	return !through && before && after ? 1 : 3;
}
