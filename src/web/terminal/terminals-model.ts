// A session's terminals as the Terminals pane holds them, and every change to them: pure functions of plain values.
// The pane shows one terminal at a time; which one is kept here, so closing it or listing them anew always leaves
// one shown while there is any.

import type { PtyInfo } from "../../protocol/methods.ts";

/** The terminals of one session, and the one shown. */
export interface TerminalsState {
	/** `loading` until the server listed them; `failed` when it couldn't. */
	readonly status: "loading" | "ready" | "failed";
	/** Why they couldn't be listed, or why the last act on them didn't work. */
	readonly error: string | undefined;
	/** In the order they were opened. */
	readonly rows: readonly PtyInfo[];
	/** The terminal shown: one of `rows`, none only while there are none. */
	readonly shown: string | undefined;
}

/** Before the server listed them. */
export const LOADING: TerminalsState = { status: "loading", error: undefined, rows: [], shown: undefined };

/** The terminal shown when none was picked, or the picked one is gone: the newest that runs, else the newest. */
function fallback(rows: readonly PtyInfo[]): string | undefined {
	return (rows.findLast((row) => row.exited === undefined) ?? rows.at(-1))?.id;
}

/** The server listed the session's terminals: the one shown stays while it is among them. */
export function listed(state: TerminalsState, rows: readonly PtyInfo[]): TerminalsState {
	const shown = rows.some((row) => row.id === state.shown) ? state.shown : fallback(rows);
	return { status: "ready", error: undefined, rows, shown };
}

/** A terminal opened: it is the one shown. */
export function opened(state: TerminalsState, row: PtyInfo): TerminalsState {
	return { ...state, error: undefined, rows: [...state.rows, row], shown: row.id };
}

/** A terminal was closed: gone from the list, and another shown in its place. */
export function closed(state: TerminalsState, id: string): TerminalsState {
	const rows = state.rows.filter((row) => row.id !== id);
	return { ...state, error: undefined, rows, shown: state.shown === id ? fallback(rows) : state.shown };
}

/** A terminal's shell ended with `code`. */
export function exited(state: TerminalsState, id: string, code: number): TerminalsState {
	if (!state.rows.some((row) => row.id === id && row.exited === undefined)) return state;
	return { ...state, rows: state.rows.map((row) => (row.id === id ? { ...row, exited: code } : row)) };
}
