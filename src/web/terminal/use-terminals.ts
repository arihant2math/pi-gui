// A session's terminals for the Terminals pane: listed from the server, moved on by its pushes and the person's acts
// (`terminals-model.ts`), each with the feed its terminal is drawn from. The server keeps the shells; the page only
// follows them, so a page that comes back (a reload, a dropped connection) lists them and attaches again, and each
// attach answers what the shell wrote so far.

import { use, useEffect, useMemo, useSyncExternalStore } from "react";
import type { PtyInfo } from "../../protocol/methods.ts";
import { ConnectionContext } from "../app/connection.tsx";
import { errorText } from "../notices/notices.ts";
import { type Server, useServer } from "../transport/server.ts";
import type { TerminalFeed } from "./terminal.tsx";
import { closed, exited, LOADING, listed, opened, type TerminalsState } from "./terminals-model.ts";

/** A terminal's size in cells. */
export type Cells = { readonly cols: number; readonly rows: number };

/** What the pane draws: the session's terminals, each one's feed, and whether a new one is being opened. */
export interface TerminalsView extends TerminalsState {
	/** Each listed terminal's feed, by id: the same one while the page stays attached to it. */
	readonly feeds: ReadonlyMap<string, TerminalFeed>;
	/** A terminal is being opened: New waits. */
	readonly pending: boolean;
}

/** A session's terminals and what the person does with them. */
export interface Terminals {
	read(): TerminalsView;
	subscribe(changed: () => void): () => void;
	/** Follows the terminals' ends, and those another page opens and closes; the answer stops that. */
	follow(): () => void;
	/** Lists the terminals and attaches to each anew. */
	load(): void;
	show(id: string): void;
	/** Opens a terminal in `cwd`, shown at once; whether it opened (a failure is the state's `error`). */
	open(cwd: string, size: Cells): Promise<boolean>;
	/** Ends a terminal and takes it off the list; rejects when the server refuses. */
	close(id: string): Promise<void>;
	/** `close`, a refusal being the state's `error`. */
	remove(id: string): void;
}

/** The terminals of `session` on `server`. */
export function terminalsOf(server: Server, session: string): Terminals {
	const listeners = new Set<() => void>();
	let state = LOADING;
	let feeds: ReadonlyMap<string, TerminalFeed> = new Map();
	let view: TerminalsView = { ...state, feeds, pending: false };

	const set = (next: TerminalsState, pending = view.pending) => {
		state = next;
		view = { ...state, feeds, pending };
		for (const changed of listeners) changed();
	};
	const failed = (error: unknown) => set({ ...state, error: errorText(error) });

	const feedOf = (id: string): TerminalFeed => ({
		replay: async () => {
			const { data, exited: code } = await server.call("pty.attach", { id });
			// It ended before the page followed it: no push says so.
			if (code !== undefined) set(exited(state, id, code));
			return data;
		},
		subscribe: (onData) =>
			server.on("pty.data", (push) => {
				if (push.id === id) onData(push.data);
			}),
		// Keys and sizes for a shell that just ended go nowhere, and there is nothing to say about it.
		write: (data) => void server.call("pty.write", { id, data }).catch(() => {}),
		resize: (cols, rows) => void server.call("pty.resize", { id, cols, rows }).catch(() => {}),
	});

	const close = async (id: string) => {
		await server.call("pty.close", { id });
		feeds = new Map([...feeds].filter(([each]) => each !== id));
		set(closed(state, id));
	};

	// The feeds it has stay: a terminal the page is attached to goes on where it is.
	const refresh = () => {
		server.call("pty.list", { session }).then(
			(rows) => {
				feeds = new Map(rows.map((row) => [row.id, feeds.get(row.id) ?? feedOf(row.id)]));
				set(listed(state, rows));
			},
			// The connection dropped: they are listed anew once it is back.
			() => {},
		);
	};

	return {
		read: () => view,
		subscribe: (changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		follow: () => {
			const stops = [
				server.on("pty.exit", ({ id, code }) => set(exited(state, id, code))),
				server.on("pty.changed", (push) => {
					if (push.session === session) refresh();
				}),
			];
			return () => {
				for (const stop of stops) stop();
			};
		},
		load: () => {
			server.call("pty.list", { session }).then(
				(rows) => {
					feeds = new Map(rows.map((row) => [row.id, feedOf(row.id)]));
					set(listed(state, rows));
				},
				(error: unknown) => set({ ...state, status: "failed", error: errorText(error) }),
			);
		},
		show: (id) => set({ ...state, shown: id }),
		open: async (cwd, size) => {
			set(state, true);
			let row: PtyInfo;
			try {
				row = await server.call("pty.open", { cwd, ...size, session });
			} catch (error) {
				set({ ...state, error: errorText(error) }, false);
				return false;
			}
			feeds = new Map(feeds).set(row.id, feedOf(row.id));
			set(opened(state, row), false);
			return true;
		},
		close,
		remove: (id) => void close(id).catch(failed),
	};
}

/** The terminals of `session`, listed when the pane mounts and again each time the connection is back after a drop. */
export function useTerminals(session: string): { terminals: Terminals; view: TerminalsView } {
	const server = useServer();
	const connection = use(ConnectionContext);
	const terminals = useMemo(() => terminalsOf(server, session), [server, session]);
	useEffect(() => {
		terminals.load();
		return terminals.follow();
	}, [terminals]);
	useEffect(() => {
		if (connection === undefined) return;
		let was = connection.state();
		return connection.subscribe(() => {
			const now = connection.state();
			// The server follows no terminal for a socket that is new: each is attached to again.
			if (now === "connected" && was !== "connected") terminals.load();
			was = now;
		});
	}, [connection, terminals]);
	return { terminals, view: useSyncExternalStore(terminals.subscribe, terminals.read) };
}
