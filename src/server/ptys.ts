// Terminals: the person's login shell on a pty, with its recent output kept so a page can pick it up again. A program
// that writes faster than the pages take it waits, as it does for any terminal: a pty that isn't read fills up, and
// writing to it blocks. Otherwise its output would queue up before all else a page is sent, its end after Ctrl+C too.

import { randomUUID } from "node:crypto";
import { userInfo } from "node:os";
import { type IPty, spawn } from "node-pty";
import type { PtyInfo } from "../protocol/methods.ts";
import { KeptOutput } from "./kept-output.ts";
import { type Page, push } from "./page.ts";

interface Terminal {
	pty: IPty;
	/** The session it was opened for, if any, and its number among that session's terminals. */
	session: string | undefined;
	number: number;
	cwd: string;
	output: KeptOutput;
	/** A page attached to a full-screen program whose screen is not all in `output`: it is to draw it again. */
	redraw: boolean;
	/** Gives the terminal its size back, while it has another one for that. */
	restore: NodeJS.Timeout | undefined;
	exited: number | undefined;
	pages: Set<Page>;
}

/**
 * How long a full-screen program has the other size that makes it draw again. One that looks at its size only after it
 * is back sees no change and draws nothing, and on a busy machine, or between two slow frames, that takes some 100 ms.
 */
const redrawMs = 500;

/** How far a page has come with the output it is sent. */
interface Reader {
	/**
	 * Characters sent that it hasn't said it took. What the socket has yet to send wouldn't do: the system and the
	 * browser hold megabytes more.
	 */
	behind: number;
	/** Runs while the page is too far behind, from when it last took something. */
	patience: NodeJS.Timeout | undefined;
	/** It took nothing for so long that no program waits for it, until it takes something again. */
	asleep: boolean;
}

/** The output a page may be behind before the programs it follows wait, in characters: a moment's drawing. */
const mostBehind = 256 * 1024;

/** How long a program waits for a page that takes nothing (one the browser froze), in milliseconds. */
const patience = 10_000;

/** Every terminal the pages opened. They outlive a page, so a reload finds them again. */
export class Ptys {
	private readonly env: NodeJS.ProcessEnv;
	private readonly changed: (session: string) => void;
	private readonly terminals = new Map<string, Terminal>();
	private readonly readers = new Map<Page, Reader>();

	/**
	 * `env` is what the shells start with; as login shells they read the person's profile on top of it. `changed`
	 * hears of a session each time one of its terminals opened or was closed.
	 */
	constructor(env: NodeJS.ProcessEnv, changed: (session: string) => void) {
		this.changed = changed;
		this.env = { ...env, TERM: "xterm-256color" };
	}

	/** Start a login shell in a folder, as one of `session`'s terminals when it names one. */
	open(cwd: string, cols: number, rows: number, session?: string): PtyInfo {
		const shell = this.env.SHELL ?? userInfo().shell ?? "/bin/sh";
		const pty = spawn(shell, ["-l"], { name: "xterm-256color", cwd, cols, rows, env: this.env });
		const id = randomUUID();
		const taken = new Set(this.list(session).map((each) => each.number));
		let number = 1;
		while (taken.has(number)) number++;
		const terminal: Terminal = {
			pty,
			session,
			number,
			cwd,
			output: new KeptOutput(),
			redraw: false,
			restore: undefined,
			exited: undefined,
			pages: new Set(),
		};
		this.terminals.set(id, terminal);
		pty.onData((data) => {
			terminal.output.add(data);
			for (const page of terminal.pages) {
				page.send(push("pty.data", { id, data }));
				this.sent(page, data.length);
			}
			if (this.waits(terminal)) pty.pause();
		});
		pty.onExit(({ exitCode }) => {
			terminal.exited = exitCode;
			for (const page of terminal.pages) page.send(push("pty.exit", { id, code: exitCode }));
		});
		if (session !== undefined) this.changed(session);
		return { id, number, cwd, exited: undefined };
	}

	/** A session's terminals, in the order they were opened. */
	list(session: string | undefined): PtyInfo[] {
		return [...this.terminals]
			.filter(([, terminal]) => terminal.session === session)
			.map(([id, { number, cwd, exited }]) => ({ id, number, cwd, exited }));
	}

	/** Follow a terminal's output for a page; answers what it wrote so far. */
	attach(page: Page, id: string): { data: string; exited: number | undefined } {
		const terminal = this.get(id);
		terminal.pages.add(page);
		terminal.redraw = terminal.output.screenCut;
		return { data: terminal.output.read(), exited: terminal.exited };
	}

	/** What a terminal wrote so far, as `attach` answers it, and the size it is written for. */
	read(id: string): { data: string; cols: number; rows: number; exited: number | undefined } {
		const { pty, output, exited } = this.get(id);
		return { data: output.read(), cols: pty.cols, rows: pty.rows, exited };
	}

	/** A page took so many more characters of output: programs that waited for it may go on. */
	taken(page: Page, chars: number): void {
		const reader = this.readers.get(page);
		if (!reader) return;
		reader.behind = Math.max(0, reader.behind - chars);
		reader.asleep = false;
		clearTimeout(reader.patience);
		reader.patience = undefined;
		this.sent(page, 0);
		this.goOn();
	}

	/** Type into a terminal. */
	write(id: string, data: string): void {
		const terminal = this.get(id);
		if (terminal.exited === undefined) terminal.pty.write(data);
	}

	/** Tell a terminal its size, as a page also does once it has attached. */
	resize(id: string, cols: number, rows: number): void {
		const terminal = this.get(id);
		if (terminal.exited !== undefined) return;
		const { pty, redraw, restore } = terminal;
		terminal.redraw = false;
		// Another page asks for the size that is about to come back: sooner, the program could miss the change.
		if (restore && pty.cols === cols && pty.rows === rows - 1) return;
		clearTimeout(restore);
		terminal.restore = undefined;
		// A full-screen program writes only what changes on its screen, and all of it when its size changes: with the
		// size it has already, it gets another one for a moment.
		if (redraw && pty.cols === cols && pty.rows === rows && rows > 1) {
			pty.resize(cols, rows - 1);
			terminal.restore = setTimeout(() => {
				terminal.restore = undefined;
				if (terminal.exited === undefined && this.terminals.has(id)) pty.resize(cols, rows);
			}, redrawMs);
		} else pty.resize(cols, rows);
	}

	/** End a terminal and forget it. */
	close(id: string): void {
		const terminal = this.terminals.get(id);
		if (!terminal) return;
		if (terminal.exited === undefined) terminal.pty.kill();
		this.terminals.delete(id);
		if (terminal.session !== undefined) this.changed(terminal.session);
	}

	/** A page is gone: it follows no terminal any more. */
	drop(page: Page): void {
		for (const terminal of this.terminals.values()) terminal.pages.delete(page);
		clearTimeout(this.readers.get(page)?.patience);
		this.readers.delete(page);
		this.goOn();
	}

	/** End a session's terminals: the session is gone. */
	closeOf(session: string): void {
		for (const { id } of this.list(session)) this.close(id);
	}

	/** End every terminal. */
	closeAll(): void {
		for (const id of [...this.terminals.keys()]) this.close(id);
	}

	/** Count what a page was sent, and once it is too far behind, how long it takes nothing. */
	private sent(page: Page, chars: number): void {
		const reader = this.readers.get(page) ?? { behind: 0, patience: undefined, asleep: false };
		this.readers.set(page, reader);
		reader.behind += chars;
		if (reader.behind <= mostBehind || reader.asleep) return;
		reader.patience ??= setTimeout(() => {
			reader.asleep = true;
			this.goOn();
		}, patience);
	}

	/** Whether a terminal's program waits: a page that follows it is too far behind, and awake. */
	private waits(terminal: Terminal): boolean {
		return [...terminal.pages].some((page) => {
			const reader = this.readers.get(page);
			return reader !== undefined && reader.behind > mostBehind && !reader.asleep;
		});
	}

	/** Read on from every terminal whose program needn't wait any more. */
	private goOn(): void {
		for (const terminal of this.terminals.values()) if (!this.waits(terminal)) terminal.pty.resume();
	}

	private get(id: string): Terminal {
		const terminal = this.terminals.get(id);
		if (!terminal) throw new Error("That terminal is closed.");
		return terminal;
	}
}
