// The terminal tools: the session's terminals, the person's and the agent's alike, listed, opened, read and typed
// into. The server holds them (server/ptys.ts) and answers what one wrote; what its screen shows of that is read here,
// by the emulator the page draws it with.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Type } from "typebox";
import type { PtyInfo } from "../../../protocol/methods.ts";
import { Ghostty } from "../../../web/terminal/ghostty.ts";
import type { HostContext } from "../../feature.ts";
import { type Tool, tool } from "./tool.ts";

const WASM = new URL("../../../web/terminal/vendor/ghostty/ghostty-vt.wasm", import.meta.url);

/** How many lines `terminal_read` answers when it isn't told. */
const LINES = 100;

let ghostty: Promise<Ghostty> | undefined;

/** The last `lines` lines a terminal of `cols` by `rows` shows after `output`: its screen, below its scrollback. */
async function screenText(output: string, cols: number, rows: number, lines: number): Promise<string> {
	ghostty ??= readFile(WASM).then((bytes) => Ghostty.load(bytes));
	const vt = (await ghostty).terminal({ cols, rows, scrollback: lines });
	try {
		vt.write(new TextEncoder().encode(output));
		// The emulator keeps its scrollback by the page, so more lines than were asked for.
		return vt.text().trimEnd().split("\n").slice(-lines).join("\n");
	} finally {
		vt.free();
	}
}

const Terminal = Type.Object({
	terminal: Type.Integer(),
	cwd: Type.String(),
	exitCode: Type.Optional(Type.Integer()),
});

const ended = (exited: number | undefined) => (exited === undefined ? {} : { exitCode: exited });

const listed = ({ number, cwd, exited }: PtyInfo) => ({ terminal: number, cwd, ...ended(exited) });

const number = Type.Integer({ minimum: 1, description: "The terminal's number, as `terminal_list` answers it." });

/** The terminal tools of a host. */
export function terminalTools(host: HostContext): Tool[] {
	return [
		tool({
			name: "terminal_list",
			description:
				"The session's terminals, as its Terminals pane lists them, the person's and the ones you opened alike: { terminals: [{ terminal, cwd, exitCode? }] }. `terminal` is the number the person knows one by (\"Terminal 2\") and the other terminal tools take, `cwd` the folder its shell started in. `exitCode` is there once its shell has ended: such a terminal can still be read.",
			input: Type.Object({}),
			output: Type.Object({ terminals: Type.Array(Terminal) }),
			readOnly: true,
			run: async () => ({ terminals: (await host.askServer("terminal.list", null)).map(listed) }),
		}),
		tool({
			name: "terminal_open",
			description:
				"Open a terminal: the person's login shell, in the session's folder or in `cwd`. It joins the session's terminals, where the person sees and uses it too (`open` with the pane \"terminal\" brings them forward), and stays until the person closes it. Use one for what keeps running or takes keys: a dev server, a REPL, a debugger. For a command whose output is all you want, your own shell tool is simpler. Answers { terminal, cwd }.",
			input: Type.Object({
				cwd: Type.Optional(Type.String({ description: "A folder, absolute or from the session's folder." })),
			}),
			output: Terminal,
			run: async ({ cwd }) =>
				listed(await host.askServer("terminal.open", { cwd: resolve(host.runtime.cwd, cwd ?? ".") })),
		}),
		tool({
			name: "terminal_read",
			description:
				"What a terminal shows: { text, exitCode? }. `text` is its screen as plain text with the scrollback before it, the last `lines` lines of that, a line the terminal wrapped being one line; of a full-screen program (an editor, a pager) it is the screen alone. A program writes when it gets to it: after you typed, give it a moment, and read again until what you wait for is there. `exitCode` is there once the terminal's shell has ended.",
			input: Type.Object({
				terminal: number,
				lines: Type.Optional(
					Type.Integer({ minimum: 1, maximum: 5000, description: `How many lines; ${LINES} when left out.` }),
				),
			}),
			output: Type.Object({ text: Type.String(), exitCode: Type.Optional(Type.Integer()) }),
			readOnly: true,
			run: async ({ terminal, lines }) => {
				const { data, cols, rows, exited } = await host.askServer("terminal.read", { number: terminal });
				return { text: await screenText(data, cols, rows, lines ?? LINES), ...ended(exited) };
			},
		}),
		tool({
			name: "terminal_write",
			description:
				'Type into a terminal, as the person\'s keys do: `data` goes to the program in it as it is. A shell runs a line at "\\r" (Enter), so end a command with it; "\\u0003" is Ctrl+C, "\\u0004" Ctrl+D, "\\u001b" Escape. It doesn\'t wait for what the program makes of it: read the terminal after. The person sees what you type and may be at work in a terminal you didn\'t open, so read such a one first. Answers {}.',
			input: Type.Object({ terminal: number, data: Type.String({ minLength: 1 }) }),
			output: Type.Object({}),
			run: async ({ terminal, data }) => {
				await host.askServer("terminal.write", { number: terminal, data });
				return {};
			},
		}),
	];
}
