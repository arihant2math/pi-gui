// From Pi Roam (apps/roam/plugins/home/intro-blocks.ts, MIT), without its smooth version (the onboarding's building
// logo) and its "ROAM" lettering; the rest unchanged.
//
// The Pi Roam intro's drawing (`intro.tsx` plays it): pi.dev's block logo built from the corners into the Pi symbol, on
// pi.dev's board, with its pieces, timing, palette and bevels; then the symbol in the brand's colors, which the intro
// carries onto the lockup's own symbol (`lockup.tsx`). Pure drawing: a frame is cells, painted on a 2D canvas context.

/**
 * A block's color: one of the falling pieces' four, the clear row's flash, the settled word's (`ink`: the page's
 * text), or one of the Pi symbol's three (`coral`, `blue`, `yellow`: the brand's logo tokens, flat).
 */
export type BlockColor = "cyan" | "red" | "green" | "orange" | "flash" | "ink" | SymbolColor;

/** The Pi symbol's colors. */
export type SymbolColor = "coral" | "blue" | "yellow";

/** The colors the page gives: its text and the symbol's three (the brand's logo tokens). */
export type Palette = { readonly ink: string } & Readonly<Record<SymbolColor, string>>;

/** Cells by `row:column` key, each with its color. */
export type Cells = ReadonlyMap<string, BlockColor>;

/** One frame of the assembly and when it starts, in milliseconds from the intro's start. */
export type Frame = { readonly at: number; readonly cells: Cells };

/** The assembly: its frames, the last the symbol in its colors, which shows from `colored` on. */
export type Assembly = { readonly frames: readonly Frame[]; readonly colored: number };

/** The logo's 8 x 9 board sits in the middle of the intro's, so the pieces start off it, in its corners. */
const X_OFFSET = 9;
const Y_OFFSET = 4;

/** The intro's board, in cells. */
export const BOARD_W = 8 + 2 * X_OFFSET;
export const BOARD_H = 9 + 2 * Y_OFFSET;

/** The Pi symbol's lit cells on its 4 x 4 grid: row, column and color (the lockup draws the same). */
export const SYMBOL: readonly (readonly [number, number, SymbolColor])[] = [
	[0, 0, "coral"],
	[0, 1, "coral"],
	[0, 2, "coral"],
	[1, 0, "blue"],
	[1, 2, "coral"],
	[2, 0, "blue"],
	[2, 1, "blue"],
	[2, 3, "yellow"],
	[3, 0, "blue"],
	[3, 3, "yellow"],
];

/** The symbol's top row and left column on the board, once the row cleared and the rest dropped. */
export const SYMBOL_TOP = 3 + Y_OFFSET;
export const SYMBOL_LEFT = 2 + X_OFFSET;

/** The logo's frame rate, and the row that clears. */
const FPS = 18;
const CLEAR_ROW = 6 + Y_OFFSET;

const FILL: Record<Exclude<BlockColor, "ink" | SymbolColor>, string> = {
	cyan: "#4B607C",
	red: "#8F4632",
	green: "#A3A473",
	orange: "#D4904E",
	flash: "#fff5b4",
};

const BORDER: Partial<Record<BlockColor, string>> = {
	cyan: "#2D3D55",
	red: "#4F271C",
	green: "#5A5A3F",
	orange: "#754F2B",
};

/** A piece: its color, its cells relative to its top-left, where it starts (a corner) and where it lands. */
type Piece = {
	readonly color: BlockColor;
	readonly cells: readonly (readonly [number, number])[];
	readonly from: readonly [number, number];
	readonly to: readonly [number, number];
};

// The pieces in the order they land, each from a corner, clockwise from the bottom left ([row, column] throughout).
const PIECES: readonly Piece[] = [
	{
		color: "orange",
		cells: [
			[0, 0],
			[0, 1],
			[0, 2],
			[0, 3],
		],
		from: [BOARD_H + 1, -4],
		to: [6 + Y_OFFSET, 1 + X_OFFSET],
	},
	{
		color: "red",
		cells: [
			[0, 0],
			[1, 0],
			[1, 1],
			[2, 0],
		],
		from: [-3, -3],
		to: [3 + Y_OFFSET, 2 + X_OFFSET],
	},
	{
		color: "cyan",
		cells: [
			[0, 0],
			[0, 1],
			[0, 2],
			[1, 2],
		],
		from: [-2, BOARD_W + 1],
		to: [2 + Y_OFFSET, 2 + X_OFFSET],
	},
	{
		color: "green",
		cells: [
			[0, 0],
			[1, 0],
			[2, 0],
			[2, 1],
		],
		from: [BOARD_H + 1, BOARD_W + 1],
		to: [4 + Y_OFFSET, 5 + X_OFFSET],
	},
];

/** How long each piece's flight takes before its distance adds to it, and the pause after each lands. */
const FLIGHT_MS = [91, 91, 91, 91];
const HOLD_AFTER_MS = [11, 11, 11, 49];

/** Where the assembly plays in an area: the board's top-left and a cell's size, in CSS pixels from the area's corner. */
export type Stage = { readonly left: number; readonly top: number; readonly cell: number };

/** The widest the board is drawn, in CSS pixels. */
const STAGE_WIDTH = 820;

/**
 * Where the assembly plays in an area `width` wide, in a view `height` tall: as wide as the area allows up to 820 px,
 * centred across it and in the view's top 70 % (from the top once it is taller), as the intro has always played.
 */
export function stageOf(width: number, height: number): Stage {
	const boardWidth = Math.min(STAGE_WIDTH, width);
	const cell = boardWidth / BOARD_W;
	return { left: (width - boardWidth) / 2, top: Math.max(0, (0.7 * height - BOARD_H * cell) / 2), cell };
}

/** The symbol on the board, in its colors. */
export const SYMBOL_CELLS: Cells = word();

/**
 * The assembly, pi.dev's frames as they always played (about 2.2 seconds): the pieces from the corners, the bottom row
 * flashing and clearing, the rest dropping in ink, then the symbol in its colors.
 */
export function assembly(): Assembly {
	const frameMs = 1000 / FPS;
	const frames: Frame[] = [];
	let at = 0;
	const still = (cells: Cells, ms: number) => {
		frames.push({ at, cells });
		at += ms;
	};
	const settled = new Map<string, BlockColor>();
	still(new Map(), 28);
	PIECES.forEach((piece, index) => {
		// pi.dev's timing: a flight lasts its base time plus a little per cell of distance past six, at most 392 ms.
		const distance = Math.max(Math.abs(piece.to[0] - piece.from[0]), Math.abs(piece.to[1] - piece.from[1]));
		const ms = Math.min(392, (FLIGHT_MS[index] ?? 91) + Math.max(0, distance - 6) * 8);
		const count = Math.max(Math.round(ms / frameMs), 7);
		for (let i = 0; i < count; i++) {
			const t = easeOutCubic((i + 1) / count);
			const y = Math.round(piece.from[0] + (piece.to[0] - piece.from[0]) * t);
			const x = Math.round(piece.from[1] + (piece.to[1] - piece.from[1]) * t);
			still(withPiece(settled, piece, y, x), frameMs);
		}
		for (const [y, x] of piece.cells) settled.set(key(piece.to[0] + y, piece.to[1] + x), piece.color);
		still(new Map(settled), 35 + (HOLD_AFTER_MS[index] ?? 0));
	});
	// The bottom row flashes while the rest turns the word's color, five times, then clears and the rest drops a row.
	for (let i = 0; i < 5; i++) {
		const cells = new Map<string, BlockColor>();
		for (const [k, color] of settled) cells.set(k, i % 2 === 0 ? "ink" : color);
		if (i % 2 === 0) for (let x = 1 + X_OFFSET; x <= 6 + X_OFFSET; x++) cells.set(key(CLEAR_ROW, x), "flash");
		still(cells, 35);
	}
	const floating = new Map<string, BlockColor>();
	for (const k of settled.keys()) if (!k.startsWith(`${CLEAR_ROW}:`)) floating.set(k, "ink");
	still(floating, 49);
	still(word("ink"), 154);
	frames.push({ at, cells: SYMBOL_CELLS });
	return { frames, colored: at };
}

/** The cells showing at `t` milliseconds into `frames` (none before the first). */
export function cellsAt(frames: readonly Frame[], t: number): Cells {
	let cells: Cells = new Map();
	for (const frame of frames) {
		if (frame.at > t) break;
		cells = frame.cells;
	}
	return cells;
}

/** The symbol on the board, in its colors or all in `color`. */
function word(color?: BlockColor): Cells {
	return new Map(SYMBOL.map(([y, x, own]) => [key(y + SYMBOL_TOP, x + SYMBOL_LEFT), color ?? own] as const));
}

function withPiece(settled: Cells, piece: Piece, y: number, x: number): Cells {
	const cells = new Map(settled);
	for (const [dy, dx] of piece.cells) cells.set(key(y + dy, x + dx), piece.color);
	return cells;
}

function key(y: number, x: number): string {
	return `${y}:${x}`;
}

function easeOutCubic(t: number): number {
	return 1 - (1 - t) ** 3;
}

/** A block at a whole or fractional cell of the board, in its color. */
type Placed = { readonly y: number; readonly x: number; readonly color: BlockColor };

/** Where the board goes on a canvas: its top-left corner and a cell's size, in device pixels (fractions allowed). */
export type Grid = { readonly left: number; readonly top: number; readonly cell: number };

/**
 * Paints `cells` on `ctx` at `grid` in the page's `palette`, every cell's edges on whole device pixels as the page's
 * own boxes are, so the symbol's flat cells match the lockup's pixel for pixel. It paints over what is there.
 */
export function paintCells(ctx: CanvasRenderingContext2D, cells: Cells, grid: Grid, palette: Palette) {
	const blocks: Placed[] = [];
	for (const [k, color] of cells) {
		const [y = 0, x = 0] = k.split(":").map(Number);
		blocks.push({ y, x, color });
	}
	paintBlocks(ctx, blocks, grid, palette);
}

/**
 * Paints `blocks` (at whole or fractional cells) on `ctx` at `grid` in the page's `palette`, each block's edges on
 * whole device pixels; blocks of one color a whole cell apart (one piece, the settled symbol) meet with fainter edges.
 * It paints over what is there.
 */
function paintBlocks(ctx: CanvasRenderingContext2D, blocks: readonly Placed[], grid: Grid, palette: Palette) {
	const xLine = (x: number) => Math.round(grid.left + x * grid.cell);
	const yLine = (y: number) => Math.round(grid.top + y * grid.cell);
	// Hundredths of a cell: a glide's fractions compare alike once rounded.
	const spot = (y: number, x: number, color: BlockColor) => `${Math.round(y * 100)}:${Math.round(x * 100)}:${color}`;
	const at = new Set(blocks.map((block) => spot(block.y, block.x, block.color)));
	for (const { y, x, color } of blocks) {
		const left = xLine(x);
		const top = yLine(y);
		const same = (dy: number, dx: number) => at.has(spot(y + dy, x + dx, color));
		paintBlock(ctx, { left, top, width: xLine(x + 1) - left, height: yLine(y + 1) - top }, color, palette, {
			top: same(-1, 0),
			right: same(0, 1),
			bottom: same(1, 0),
			left: same(0, -1),
		});
	}
}

type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Sides = { readonly top: boolean; readonly right: boolean; readonly bottom: boolean; readonly left: boolean };

/**
 * One block as pi.dev draws it: its face, lighter above and darker below, and bevelled edges, fainter where it meets a
 * block of its own color. The flash, the word's color and the symbol's are flat.
 */
function paintBlock(ctx: CanvasRenderingContext2D, box: Box, color: BlockColor, palette: Palette, same: Sides) {
	ctx.fillStyle =
		color === "ink" || color === "coral" || color === "blue" || color === "yellow" ? palette[color] : FILL[color];
	ctx.fillRect(box.left, box.top, box.width, box.height);
	const border = BORDER[color];
	if (border === undefined) return;
	const inner = { left: box.left + 1, top: box.top + 1, width: box.width - 2, height: box.height - 2 };
	const inset = box.width > 4 && box.height > 4;
	const fill = (style: string, alpha: number, x: number, y: number, w: number, h: number) => {
		if (alpha <= 0 || w <= 0 || h <= 0) return;
		ctx.globalAlpha = alpha;
		ctx.fillStyle = style;
		ctx.fillRect(x, y, w, h);
		ctx.globalAlpha = 1;
	};
	if (inner.width > 0 && inner.height > 0) {
		const upper = Math.max(1, Math.floor(inner.height * 0.55));
		fill("#ffffff", 0.08, inner.left, inner.top, inner.width, upper);
		fill("#000000", 0.06, inner.left, inner.top + upper, inner.width, inner.height - upper);
	}
	const topOuter = same.top ? 1 : 2;
	const topInner = same.top ? 0.5 : 1;
	const bottomOuter = same.bottom ? 1 : 2;
	const bottomInner = same.bottom ? 0.5 : 1;
	fill("#ffffff", same.top ? Math.max(0.12, 0.28 * 0.45) : 0.28, box.left, box.top, box.width, topOuter);
	fill(border, same.bottom ? 0.24 : 1, box.left, box.top + box.height - bottomOuter, box.width, bottomOuter);
	if (inset) {
		fill("#ffffff", same.top ? 0.06 : 0.14, inner.left, box.top + topOuter, inner.width, topInner);
		const y = box.top + box.height - bottomOuter - bottomInner;
		fill(border, same.bottom ? 0.12 : 0.78, inner.left, y, inner.width, bottomInner);
	}
	const leftOuter = same.left ? 1 : 2;
	const rightOuter = same.right ? 1 : 2;
	fill(border, same.left ? 0.22 : 0.62, box.left, box.top, leftOuter, box.height);
	fill(border, same.right ? 0.22 : 0.62, box.left + box.width - rightOuter, box.top, rightOuter, box.height);
	if (inset) {
		fill(
			same.left ? "#ffffff" : border,
			same.left ? 0.08 : 0.38,
			inner.left,
			inner.top,
			same.left ? 0.5 : 1,
			inner.height,
		);
		const x = box.left + box.width - rightOuter;
		fill(same.right ? "#ffffff" : border, same.right ? 0.08 : 0.38, x, inner.top, same.right ? 0.5 : 1, inner.height);
	}
}
