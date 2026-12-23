// What a few programs write to a terminal, as recorded byte streams for the fixtures: colours and text styles, a
// table wider than a narrow pane, a progress bar that rewrites its line, and a full-screen program on the alternate
// screen.

const ESC = "\x1b";
const CSI = `${ESC}[`;
const RESET = `${CSI}0m`;

/** `text` in the SGR attributes `codes`. */
function sgr(codes: string, text: string): string {
	return `${CSI}${codes}m${text}${RESET}`;
}

const PROMPT = `${sgr("1;32", "ann@mac")}:${sgr("1;34", "~/code/webshop")}$ `;

/** A shell's prompt, the command typed at it, and what it printed. */
function ran(command: string, output: string): string {
	return `${PROMPT}${command}\r\n${output}`;
}

const NAMES = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];

/** A listing in colours, the sixteen ANSI colours, a 256-colour ramp, a true-colour ramp, and each text style. */
export const colours = [
	ran(
		"ls -la --color",
		[
			"total 48",
			`drwxr-xr-x  9 ann staff   288 Jan  3 10:12 ${sgr("1;34", ".")}`,
			`drwxr-xr-x  9 ann staff   288 Jan  3 10:12 ${sgr("1;34", "src")}`,
			`-rwxr-xr-x  1 ann staff  1204 Jan  3 09:58 ${sgr("1;32", "deploy.sh")}`,
			`lrwxr-xr-x  1 ann staff    11 Jan  2 17:40 ${sgr("1;36", "latest")} -> build/0.4.2`,
			`-rw-r--r--  1 ann staff  2048 Jan  3 10:02 ${sgr("1;31", "release.tar.gz")}`,
			"-rw-r--r--  1 ann staff   512 Jan  3 10:02 package.json",
			"",
		].join("\r\n"),
	),
	ran(
		"./palette",
		[
			NAMES.map((name, index) => sgr(String(30 + index), name.padEnd(8))).join(""),
			NAMES.map((name, index) => sgr(String(90 + index), name.padEnd(8))).join(""),
			NAMES.map((_, index) => sgr(String(40 + index), "        ")).join(""),
			NAMES.map((_, index) => sgr(String(100 + index), "        ")).join(""),
			Array.from({ length: 36 }, (_, index) => sgr(`48;5;${16 + index * 6}`, "  ")).join(""),
			Array.from({ length: 64 }, (_, index) => sgr(`48;2;${index * 4};${96};${255 - index * 4}`, " ")).join(""),
			[
				sgr("1", "bold"),
				sgr("2", "faint"),
				sgr("3", "italic"),
				sgr("4", "underline"),
				sgr("9", "strikethrough"),
				sgr("7", "inverse"),
				sgr("1;3;4;35", "all of them"),
			].join("  "),
			"",
		].join("\r\n"),
	),
	ran("git log --oneline --color | head -3", ""),
	`${sgr("33", "4f2a91c")} ${sgr("1;36", "(HEAD -> ")}${sgr("1;32", "main")}${sgr("1;36", ")")} Round the cart total once\r\n`,
	`${sgr("33", "b7710de")} Add a test for an empty cart\r\n`,
	`${sgr("33", "09c4e55")} 日本語のコミット in the subject\r\n`,
	PROMPT,
].join("");

const COLUMNS = [
	"id",
	"customer",
	"email",
	"city",
	"plan",
	"seats",
	"renews",
	"owner",
	"mrr",
	"status",
	"last invoice",
	"notes",
];
const ROW = [
	"1042",
	"Nordwind Handel GmbH",
	"billing@nordwind.example",
	"Hamburg",
	"Business",
	"48",
	"2026-03-01",
	"m.okafor",
	"$2,304.00",
	"active",
	"INV-2026-0117",
	"asked for an annual quote",
];
const ROWS = [
	ROW,
	ROW.map((cell, index) => (index === 0 ? "1043" : index === 9 ? "past due" : cell)),
	ROW.map((cell, index) => (index === 0 ? "1044" : index === 3 ? "København" : cell)),
];
const WIDTHS = COLUMNS.map((column, index) => Math.max(column.length, ...ROWS.map((row) => row[index]?.length ?? 0)));
const rule = (left: string, mid: string, right: string) =>
	`${left}${WIDTHS.map((width) => "─".repeat(width + 2)).join(mid)}${right}`;
const line = (cells: readonly string[]) =>
	`│${cells.map((cell, index) => ` ${cell.padEnd(WIDTHS[index] ?? 0)} `).join("│")}│`;

/** A query's result as a boxed table of twelve columns: wider than any pane, so each of its lines wraps. */
export const wideTable = [
	ran(
		'psql -c "select * from accounts limit 3"',
		[
			rule("┌", "┬", "┐"),
			line(COLUMNS),
			rule("├", "┼", "┤"),
			...ROWS.map(line),
			rule("└", "┴", "┘"),
			"(3 rows)",
			"",
		].join("\r\n"),
	),
	PROMPT,
].join("");

/** One state of a download's line: a bar of block elements `percent` full, rewritten in place. */
function bar(percent: number): string {
	const eighths = Math.round((percent / 100) * 40 * 8);
	const whole = Math.floor(eighths / 8);
	const part = ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉"][eighths % 8] ?? "";
	const drawn = `${"█".repeat(whole)}${part}`.padEnd(40);
	return `\r${CSI}K  node_modules ${sgr("36", drawn)}▏ ${String(percent).padStart(3)}%  ${(percent * 1.84).toFixed(1)} MB`;
}

/** An install whose progress bar rewrote its line many times; the last package's bar stands at 63%. */
export const progressBar = [
	ran("npm install", ""),
	...Array.from({ length: 21 }, (_, step) => bar(step * 5)),
	`\r${CSI}K${sgr("32", "✔")} resolved 412 packages\r\n`,
	...Array.from({ length: 64 }, (_, step) => bar(step)),
].join("");

const PROCESSES = [
	["48211", "node", "38.2", "412M", "running"],
	["  612", "WindowServer", "9.7", "1.1G", "sleeping"],
	["47990", "esbuild", "4.1", "96M", "running"],
	["  103", "kernel_task", "3.3", "88M", "sleeping"],
	["48302", "top", "2.9", "6M", "running"],
	["  844", "Terminal", "0.8", "164M", "sleeping"],
];

/**
 * A process viewer on the alternate screen, drawn by moving the cursor, narrow enough for a pane beside the
 * conversation; under it the shell's own screen waits.
 */
export const fullScreen = [
	ran("ls", "README.md  package.json  src  test\r\n"),
	`${PROMPT}top`,
	`${CSI}?1049h${CSI}H${CSI}2J${CSI}?25l`,
	`${CSI}1;1HProcesses: 412 total, 3 running`,
	`${CSI}2;1HCPU: ${sgr("32", "12.4% user")}, ${sgr("31", "6.1% sys")}`,
	`${CSI}3;1HMem ${sgr("32", "█".repeat(12))}${sgr("2", "░".repeat(9))} 9.1G/16G`,
	`${CSI}5;1H${sgr("7", "  PID COMMAND      %CPU   MEM STATE   ")}`,
	...PROCESSES.map(
		([pid = "", command = "", cpu = "", memory = "", state = ""], index) =>
			`${CSI}${6 + index};1H${pid} ${command.padEnd(12)} ${cpu.padStart(4)} ${memory.padStart(5)} ${state === "running" ? sgr("1;32", state) : state}`,
	),
].join("");

/** A shell that ran a command and ended. */
export const ended = [
	ran(
		"npm test",
		`${sgr("32", "✔")} cart total rounds once (4 ms)\r\n${sgr("31", "✖")} empty cart checks out (11 ms)\r\n`,
	),
	ran("exit 1", "logout\r\n"),
].join("");
