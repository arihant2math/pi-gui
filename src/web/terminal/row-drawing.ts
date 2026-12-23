// From Pi Roam (apps/roam/plugins/terminals/row-drawing.ts), with a run of full blocks or of one shade drawn as one
// box.
//
// One terminal row drawn into the DOM from libghostty's cells: ASCII runs of one style as text, so the browser's own
// selection and copy work on the output; every other character in a box of its cell width, so fallback fonts with
// other advances keep their columns; block elements as rectangles, which font glyphs leave gaps between. A cell is
// rarely a whole number of pixels wide, so a progress bar's full blocks side by side are one rectangle: boxes of a
// cell each show a seam where two meet.

import { BOLD, type Cell, FAINT, INVERSE, INVISIBLE, ITALIC, OVERLINE, STRIKETHROUGH, UNDERLINE } from "./ghostty.ts";

/** The class names a drawn row's boxes take: a character on its cells, and a block element. */
export type RowClasses = { readonly cell: string; readonly block: string };

/** Draws `cells` into `row`, each cell `cellWidth` pixels wide, replacing what it showed. */
export function drawRow(row: HTMLElement, cells: readonly Cell[], cellWidth: number, classes: RowClasses): void {
	const fragment = document.createDocumentFragment();
	// The open ASCII run, its look and its text: a cell of the same look joins it; its text is set once it closes.
	let run: HTMLSpanElement | undefined;
	let runLook: Look | undefined;
	let runText = "";
	// The open run of one block element that fills its cells evenly, and the cells it covers so far.
	let bar: { readonly span: HTMLSpanElement; readonly text: string; readonly look: Look; cells: number } | undefined;
	const close = () => {
		if (run !== undefined) run.textContent = runText;
		run = undefined;
		bar = undefined;
	};
	for (const cell of cells) {
		if (cell.width === 0) continue;
		const look = lookOf(cell);
		const text = cell.flags & INVISIBLE || cell.text === "" ? " " : cell.text;
		const ascii = cell.width === 1 && text.length === 1 && text.charCodeAt(0) < 0x7f;
		if (ascii && run !== undefined && runLook !== undefined && sameLook(look, runLook)) {
			runText += text;
			continue;
		}
		const block = BLOCKS[text];
		if (block !== undefined && bar !== undefined && bar.text === text && sameLook(look, bar.look)) {
			bar.cells += cell.width;
			drawBlock(bar.span, block, look, bar.cells * cellWidth);
			continue;
		}
		close();
		if (block !== undefined) {
			const span = document.createElement("span");
			span.className = classes.block;
			drawBlock(span, block, look, cell.width * cellWidth);
			fragment.append(span);
			if (isEven(block)) bar = { span, text, look, cells: cell.width };
			continue;
		}
		const span = textBox(text, look);
		if (ascii) {
			run = span;
			runLook = look;
			runText = text;
		} else {
			span.className = classes.cell;
			span.style.width = `${cell.width * cellWidth}px`;
		}
		fragment.append(span);
	}
	close();
	row.replaceChildren(fragment);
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

/** CSS background layers drawing `block` in `color` over a box `width` pixels wide and a cell high. */
function blockLayers(block: Block, color: string, width: number): string {
	if (typeof block === "number") {
		const shade = `color-mix(in srgb, ${color} ${block * 100}%, transparent)`;
		return `linear-gradient(${shade}, ${shade})`;
	}
	return block
		.map(([left, top, right, bottom]) => {
			const x = `${(left / 8) * width}px`;
			const y = `calc(var(--cell-height) * ${top / 8})`;
			const w = `${((right - left) / 8) * width}px`;
			const h = `calc(var(--cell-height) * ${(bottom - top) / 8})`;
			return `linear-gradient(${color}, ${color}) ${x} ${y} / ${w} ${h} no-repeat`;
		})
		.join(", ");
}
