// From Pi Roam (apps/roam/plugins/terminals/row-drawing.ts), with a run of full blocks or of one shade drawn as one
// box.
//
// One terminal row drawn into the DOM from libghostty's cells: ASCII runs of one style as text, so the browser's own
// selection and copy work on the output; every other character in a box of its cell width, so fallback fonts with
// other advances keep their columns; block elements and box-drawing lines (box-lines.ts) as rectangles, which font
// glyphs leave gaps between. A cell is rarely a whole number of pixels wide, so a progress bar's full blocks side by
// side are one rectangle: boxes of a cell each show a seam where two meet.

import { type BoxLines, boxLines, type Rect } from "./box-lines.ts";
import { BOLD, type Cell, FAINT, INVERSE, INVISIBLE, ITALIC, OVERLINE, STRIKETHROUGH, UNDERLINE } from "./ghostty.ts";
import type { CellSize } from "./screen.ts";

/** The class names a drawn row's boxes take: a character on its cells, a block element, and a box-drawing line. */
export type RowClasses = { readonly cell: string; readonly block: string; readonly lines: string };

/** Draws `cells` into `row`, each cell of size `size`, replacing what it showed. */
export function drawRow(row: HTMLElement, cells: readonly Cell[], size: CellSize, classes: RowClasses): void {
	const fragment = document.createDocumentFragment();
	// The open ASCII run, its look, its text and its first column: a cell of the same look joins it; its text and width
	// are set once it closes.
	let run: HTMLSpanElement | undefined;
	let runLook: Look | undefined;
	let runText = "";
	let runStart = 0;
	// The open run of one block element that fills its cells evenly, and its first column.
	let bar: { readonly span: HTMLSpanElement; readonly text: string; readonly look: Look; start: number } | undefined;
	const close = () => {
		if (run !== undefined) {
			run.textContent = runText;
			// An ASCII run has a character per column.
			run.style.width = `${widthOf(runStart, runStart + runText.length, size.width)}px`;
		}
		run = undefined;
		bar = undefined;
	};
	// The column after the cells drawn so far.
	let column = 0;
	for (const cell of cells) {
		if (cell.width === 0) continue;
		const start = column;
		column += cell.width;
		const look = lookOf(cell);
		const text = cell.flags & INVISIBLE || cell.text === "" ? " " : cell.text;
		const ascii = cell.width === 1 && text.length === 1 && text.charCodeAt(0) < 0x7f;
		if (ascii && run !== undefined && runLook !== undefined && sameLook(look, runLook)) {
			runText += text;
			continue;
		}
		const block = BLOCKS[text];
		if (block !== undefined && bar !== undefined && bar.text === text && sameLook(look, bar.look)) {
			drawBlock(bar.span, block, look, widthOf(bar.start, column, size.width));
			continue;
		}
		close();
		if (block !== undefined) {
			const span = document.createElement("span");
			span.className = classes.block;
			drawBlock(span, block, look, widthOf(start, column, size.width));
			fragment.append(span);
			if (isEven(block)) bar = { span, text, look, start };
			continue;
		}
		const span = textBox(text, look);
		if (ascii) {
			run = span;
			runLook = look;
			runText = text;
			runStart = start;
		} else {
			span.className = classes.cell;
			span.style.width = `${widthOf(start, column, size.width)}px`;
			const lines = boxLines(text, size);
			if (lines !== undefined) {
				span.className = classes.lines;
				drawLines(span, lines, look);
			}
		}
		fragment.append(span);
	}
	close();
	row.replaceChildren(fragment);
}

/**
 * The width in pixels of a box from column `start` up to `end`. Browsers cut a width down to 1/64 of a device pixel, so
 * boxes of a cell's own width each lose a little, and a hundred of them end a pixel or two before the text of the row
 * below: a frame's lines would not meet. So each box is a whole number of those units, from one column's nearest unit to
 * the other's (and a quarter more, for the cut to end on it).
 */
function widthOf(start: number, end: number, cellWidth: number): number {
	const units = 64 * devicePixelRatio;
	return (Math.round(end * cellWidth * units) - Math.round(start * cellWidth * units) + 0.25) / units;
}

/** A cell's look: its colors as CSS (`""`: the terminal's own) after inverse, and its text styles. */
type Look = { readonly color: string; readonly background: string; readonly styles: number };

/** The text styles a box draws (inverse and invisible are applied before). */
const STYLES = BOLD | ITALIC | FAINT | UNDERLINE | STRIKETHROUGH | OVERLINE;

/** The look of `cell`. */
function lookOf(cell: Cell): Look {
	const color = cell.fg === -1 ? "" : hex(cell.fg);
	const background = cell.bg === -1 ? "" : hex(cell.bg);
	const styles = cell.flags & STYLES;
	if ((cell.flags & INVERSE) === 0) return { color, background, styles };
	return { color: background || "var(--term-bg)", background: color || "var(--term-fg)", styles };
}

/** Whether two looks draw alike. */
function sameLook(a: Look, b: Look): boolean {
	return a.color === b.color && a.background === b.background && a.styles === b.styles;
}

/** `color` (0xRRGGBB) as CSS. */
function hex(color: number): string {
	return `#${color.toString(16).padStart(6, "0")}`;
}

/** A span of `text` in `look`. */
function textBox(text: string, look: Look): HTMLSpanElement {
	const span = document.createElement("span");
	span.textContent = text;
	if (look.color !== "") span.style.color = look.color;
	if (look.background !== "") span.style.background = look.background;
	if (look.styles & BOLD) span.style.fontWeight = "bold";
	if (look.styles & ITALIC) span.style.fontStyle = "italic";
	if (look.styles & FAINT) span.style.opacity = "0.6";
	const lines = [
		look.styles & UNDERLINE ? "underline" : "",
		look.styles & STRIKETHROUGH ? "line-through" : "",
		look.styles & OVERLINE ? "overline" : "",
	]
		.filter((line) => line !== "")
		.join(" ");
	if (lines !== "") span.style.textDecoration = lines;
	return span;
}

/** A block element: rectangles of the cell in eighths `[left, top, right, bottom]`, or a shade's opacity. */
type Block = readonly (readonly [number, number, number, number])[] | number;

/** Block elements (U+2580 to U+259F), drawn by the terminal as rectangles (half-block art keeps no gaps). */
const BLOCKS: Readonly<Record<string, Block>> = {
	"▀": [[0, 0, 8, 4]],
	"▁": [[0, 7, 8, 8]],
	"▂": [[0, 6, 8, 8]],
	"▃": [[0, 5, 8, 8]],
	"▄": [[0, 4, 8, 8]],
	"▅": [[0, 3, 8, 8]],
	"▆": [[0, 2, 8, 8]],
	"▇": [[0, 1, 8, 8]],
	"█": [[0, 0, 8, 8]],
	"▉": [[0, 0, 7, 8]],
	"▊": [[0, 0, 6, 8]],
	"▋": [[0, 0, 5, 8]],
	"▌": [[0, 0, 4, 8]],
	"▍": [[0, 0, 3, 8]],
	"▎": [[0, 0, 2, 8]],
	"▏": [[0, 0, 1, 8]],
	"▐": [[4, 0, 8, 8]],
	"░": 0.25,
	"▒": 0.5,
	"▓": 0.75,
	"▔": [[0, 0, 8, 1]],
	"▕": [[7, 0, 8, 8]],
	"▖": [[0, 4, 4, 8]],
	"▗": [[4, 4, 8, 8]],
	"▘": [[0, 0, 4, 4]],
	"▙": [
		[0, 0, 4, 8],
		[4, 4, 8, 8],
	],
	"▚": [
		[0, 0, 4, 4],
		[4, 4, 8, 8],
	],
	"▛": [
		[0, 0, 8, 4],
		[0, 4, 4, 8],
	],
	"▜": [
		[0, 0, 8, 4],
		[4, 4, 8, 8],
	],
	"▝": [[4, 0, 8, 4]],
	"▞": [
		[4, 0, 8, 4],
		[0, 4, 4, 8],
	],
	"▟": [
		[4, 0, 8, 8],
		[0, 4, 4, 8],
	],
};

/** Whether `block` looks the same all across its cell (a shade, the full block): side by side, they are one box. */
function isEven(block: Block): boolean {
	return typeof block === "number" || block.every(([left, , right]) => left === 0 && right === 8);
}

/** Makes `span` a box `width` pixels wide drawing `block` in the look's color over its background. */
function drawBlock(span: HTMLSpanElement, block: Block, look: Look, width: number): void {
	span.style.width = `${width}px`;
	const layers = blockLayers(block, look.color || "var(--term-fg)", width);
	span.style.background = look.background === "" ? layers : `${layers}, ${look.background}`;
}

/**
 * CSS background layers drawing `block` in `color` over a box `width` pixels wide and a cell high. A rectangle that
 * meets the box's edge goes past it: the box is cut on a whole device pixel, where the next one begins, but a
 * rectangle that ends on a fraction of a pixel covers it only partly, and a line of the background shows between the two.
 */
function blockLayers(block: Block, color: string, width: number): string {
	if (typeof block === "number") {
		const shade = `color-mix(in srgb, ${color} ${block * 100}%, transparent)`;
		return `linear-gradient(${shade}, ${shade})`;
	}
	// The pixels an edge at `eighths` of the box is moved out by: two, so that it is one also on a page zoomed out to half.
	const past = (eighths: number) => (eighths === 0 ? -2 : eighths === 8 ? 2 : 0);
	return block
		.map(([left, top, right, bottom]) => {
			const x = `${(left / 8) * width + past(left)}px`;
			const y = `calc(var(--cell-height) * ${top / 8} + ${past(top)}px)`;
			const w = `${((right - left) / 8) * width + past(right) - past(left)}px`;
			const h = `calc(var(--cell-height) * ${(bottom - top) / 8} + ${past(bottom) - past(top)}px)`;
			return `linear-gradient(${color}, ${color}) ${x} ${y} / ${w} ${h} no-repeat`;
		})
		.join(", ");
}

/** Draws `lines` in the look's color over `span` (its `--lines`), whose character stays, unseen, to be copied. */
function drawLines(span: HTMLSpanElement, { rects, arc }: BoxLines, look: Look): void {
	const color = look.color || "var(--term-fg)";
	const layers = rects.map((rect) => layerAt(`linear-gradient(${color}, ${color})`, rect));
	if (arc !== undefined) {
		const [x, y] = arc.centre;
		const outer = arc.square.right - arc.square.left;
		const inner = outer - arc.thickness;
		// Half a pixel from clear to the line's color: a gradient's hard stops are jagged.
		const stops = `transparent ${inner - 0.25}px, ${color} ${inner + 0.25}px ${outer - 0.25}px, transparent ${outer + 0.25}px`;
		layers.push(layerAt(`radial-gradient(circle at ${x}px ${y}px, ${stops})`, arc.square));
	}
	span.style.setProperty("--lines", layers.join(", "));
	span.style.color = "transparent";
	span.style.textDecorationColor = color;
}

/** A CSS background layer of `image` at `rect`. */
function layerAt(image: string, { left, top, right, bottom }: Rect): string {
	return `${image} ${left}px ${top}px / ${right - left}px ${bottom - top}px no-repeat`;
}
