// Text styled for a terminal, converted for the page: its plain text, and HTML spans carrying its colours.
//
// Only SGR sequences mean anything here; every other escape sequence is dropped. The HTML holds nothing but escaped
// text inside `<span style>` elements whose styles are built from numbers, so the page can insert it as it is.

import type { StyledText } from "../protocol/session.ts";

// CSI and OSC sequences, then any other two-byte escape.
const ESCAPE = /\x1b\[([0-9;:]*)([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]/g;

// The sixteen basic colours; the page may set `--ansi-<n>` to its own.
const BASIC = [
	"#000000",
	"#cd3131",
	"#0dbc79",
	"#e5e510",
	"#2472c8",
	"#bc3fbc",
	"#11a8cd",
	"#e5e5e5",
	"#666666",
	"#f14c4c",
	"#23d18b",
	"#f5f543",
	"#3b8eea",
	"#d670d6",
	"#29b8db",
	"#ffffff",
];

interface Style {
	fg: string | undefined;
	bg: string | undefined;
	bold: boolean;
	dim: boolean;
	italic: boolean;
	underline: boolean;
	strike: boolean;
	inverse: boolean;
}

const PLAIN: Style = {
	fg: undefined,
	bg: undefined,
	bold: false,
	dim: false,
	italic: false,
	underline: false,
	strike: false,
	inverse: false,
};

function indexed(n: number): string {
	if (n < 16) return `var(--ansi-${n},${BASIC[n]})`;
	if (n >= 232) {
		const level = 8 + (n - 232) * 10;
		return `rgb(${level},${level},${level})`;
	}
	const channel = (value: number) => (value === 0 ? 0 : 55 + value * 40);
	const cube = n - 16;
	return `rgb(${channel(Math.floor(cube / 36))},${channel(Math.floor(cube / 6) % 6)},${channel(cube % 6)})`;
}

/** The colour an extended colour sequence (`38;5;n` or `38;2;r;g;b`) names, and how many codes it took. */
function extended(codes: number[], at: number): { color: string | undefined; used: number } {
	if (codes[at + 1] === 5) return { color: indexed(codes[at + 2] ?? 0), used: 2 };
	if (codes[at + 1] === 2) {
		const [r, g, b] = [codes[at + 2] ?? 0, codes[at + 3] ?? 0, codes[at + 4] ?? 0];
		return { color: `rgb(${r & 255},${g & 255},${b & 255})`, used: 4 };
	}
	return { color: undefined, used: 0 };
}

function applySgr(style: Style, params: string): Style {
	const codes = params === "" ? [0] : params.split(/[;:]/).map(Number);
	let next = style;
	for (let i = 0; i < codes.length; i++) {
		const code = codes[i];
		if (code === 0) next = PLAIN;
		else if (code === 1) next = { ...next, bold: true };
		else if (code === 2) next = { ...next, dim: true };
		else if (code === 3) next = { ...next, italic: true };
		else if (code === 4) next = { ...next, underline: true };
		else if (code === 7) next = { ...next, inverse: true };
		else if (code === 9) next = { ...next, strike: true };
		else if (code === 22) next = { ...next, bold: false, dim: false };
		else if (code === 23) next = { ...next, italic: false };
		else if (code === 24) next = { ...next, underline: false };
		else if (code === 27) next = { ...next, inverse: false };
		else if (code === 29) next = { ...next, strike: false };
		else if (code >= 30 && code <= 37) next = { ...next, fg: indexed(code - 30) };
		else if (code === 39) next = { ...next, fg: undefined };
		else if (code >= 40 && code <= 47) next = { ...next, bg: indexed(code - 40) };
		else if (code === 49) next = { ...next, bg: undefined };
		else if (code >= 90 && code <= 97) next = { ...next, fg: indexed(code - 82) };
		else if (code >= 100 && code <= 107) next = { ...next, bg: indexed(code - 92) };
		else if (code === 38 || code === 48) {
			const { color, used } = extended(codes, i);
			next = code === 38 ? { ...next, fg: color } : { ...next, bg: color };
			i += used;
		}
	}
	return next;
}

function css(style: Style): string {
	const fg = style.inverse ? (style.bg ?? "Canvas") : style.fg;
	const bg = style.inverse ? (style.fg ?? "CanvasText") : style.bg;
	const rules: string[] = [];
	if (fg) rules.push(`color:${fg}`);
	if (bg) rules.push(`background-color:${bg}`);
	if (style.bold) rules.push("font-weight:bold");
	if (style.dim) rules.push("opacity:0.6");
	if (style.italic) rules.push("font-style:italic");
	if (style.underline || style.strike) {
		rules.push(
			`text-decoration:${[style.underline && "underline", style.strike && "line-through"].filter(Boolean).join(" ")}`,
		);
	}
	return rules.join(";");
}

function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** A line of terminal text as the page shows it. */
export function styled(ansi: string): StyledText {
	let text = "";
	let html = "";
	let style = PLAIN;
	let last = 0;
	const flush = (chunk: string) => {
		if (chunk === "") return;
		text += chunk;
		const rules = css(style);
		html += rules ? `<span style="${rules}">${escapeHtml(chunk)}</span>` : escapeHtml(chunk);
	};
	for (const match of ansi.matchAll(ESCAPE)) {
		flush(ansi.slice(last, match.index));
		last = match.index + match[0].length;
		if (match[2] === "m") style = applySgr(style, match[1]);
	}
	flush(ansi.slice(last));
	return { text, html };
}
