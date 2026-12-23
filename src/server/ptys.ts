// Terminals: the person's login shell on a pty, with its recent output kept so a page can pick it up again.

import { randomUUID } from "node:crypto";
import { userInfo } from "node:os";
import { type IPty, spawn } from "node-pty";
import { type Page, push } from "./page.ts";

interface Terminal {
	pty: IPty;
	/** The newest output, at most `keptOutput` characters of it. */
	output: string;
	exited: number | undefined;
	pages: Set<Page>;
}

const keptOutput = 256 * 1024;

/** Every terminal the pages opened. They outlive a page, so a reload finds them again. */
export class Ptys {
	private readonly env: NodeJS.ProcessEnv;
	private readonly terminals = new Map<string, Terminal>();

	/** `env` is what the shells start with; as login shells they read the person's profile on top of it. */
	constructor(env: NodeJS.ProcessEnv) {
		this.env = { ...env, TERM: "xterm-256color" };
	}

	/** Start a login shell in a folder. */
	open(cwd: string, cols: number, rows: number): string {
		const shell = this.env.SHELL ?? userInfo().shell ?? "/bin/sh";
		const pty = spawn(shell, ["-l"], { name: "xterm-256color", cwd, cols, rows, env: this.env });
		const id = randomUUID();
		const terminal: Terminal = { pty, output: "", exited: undefined, pages: new Set() };
		this.terminals.set(id, terminal);
		pty.onData((data) => {
			terminal.output = (terminal.output + data).slice(-keptOutput);
			for (const page of terminal.pages) page.send(push("pty.data", { id, data }));
		});
		pty.onExit(({ exitCode }) => {
			terminal.exited = exitCode;
			for (const page of terminal.pages) page.send(push("pty.exit", { id, code: exitCode }));
		});
		return id;
	}

	/** Follow a terminal's output for a page; answers what it wrote so far. */
	attach(page: Page, id: string): { data: string; exited: number | undefined } {
		const terminal = this.get(id);
		terminal.pages.add(page);
		return { data: terminal.output, exited: terminal.exited };
	}

	/** Type into a terminal. */
	write(id: string, data: string): void {
		const terminal = this.get(id);
		if (terminal.exited === undefined) terminal.pty.write(data);
	}

	/** Tell a terminal its size. */
	resize(id: string, cols: number, rows: number): void {
		const terminal = this.get(id);
		if (terminal.exited === undefined) terminal.pty.resize(cols, rows);
	}

	/** End a terminal and forget it. */
	close(id: string): void {
		const terminal = this.terminals.get(id);
		if (terminal?.exited === undefined) terminal?.pty.kill();
		this.terminals.delete(id);
	}

	/** A page is gone: it follows no terminal any more. */
	drop(page: Page): void {
		for (const terminal of this.terminals.values()) terminal.pages.delete(page);
	}

	/** End every terminal. */
	closeAll(): void {
		for (const id of [...this.terminals.keys()]) this.close(id);
	}

	private get(id: string): Terminal {
		const terminal = this.terminals.get(id);
		if (!terminal) throw new Error("That terminal is closed.");
		return terminal;
	}
}
