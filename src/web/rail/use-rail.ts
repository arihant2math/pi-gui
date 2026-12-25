// Gathers what the rail's model is made from: the session list, what the page knows of its open sessions, the unread
// marks, the place, and the person's folds; and keeps the unread marks current while the list moves.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePlace } from "../app/router.ts";
import { KeptValues } from "../conversation/model/kept.ts";
import { stored, useStored } from "../kit/stored.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useSessionIndex, useSessionIndexStore } from "../stores/session-index.ts";
import { keepRead, nextUnread, unread as unreadStore } from "../stores/unread.ts";
import {
	FIRST_PAGE,
	keptProject,
	keptRow,
	NEXT_PAGE,
	type RailProject,
	type RailSession,
	railProjects,
	railRecent,
} from "./rail-model.ts";
import { threadList, threadScope } from "./thread-list.ts";
import { railThreads, SETTLED, SETTLED_PAGE, type Threads } from "./threads-model.ts";

/** The rail as its view draws it. */
export type Rail =
	| { kind: "loading" }
	| { kind: "failed"; retry(): void }
	| {
			kind: "ready";
			/** The newest sessions of all, and those that are working or want the person. */
			recent: RailProject;
			projects: RailProject[];
			/** Fold or open a project. */
			fold(cwd: string, folded: boolean): void;
			/** Show a project's next page of sessions. */
			showMore(cwd: string): void;
			/** Keep a row where it stands while the person is at it; `undefined` lets it go. */
			hold(row: RailSession | undefined): void;
	  }
	| {
			/** The other form: one list of every project's sessions (threads.tsx). */
			kind: "threads";
			threads: Threads;
			/** Show one project's sessions, by its folder, or everyone's (`null`). */
			setScope(cwd: string | null): void;
			fold(key: string, folded: boolean): void;
			showMore(key: string): void;
			hold(row: RailSession | undefined): void;
	  };

/** The folds the person set, by folder. */
const foldsStore = stored<Record<string, boolean>>("pi-gui.rail-folds", {}, (raw) =>
	typeof raw === "object" && raw !== null && Object.values(raw).every((value) => typeof value === "boolean")
		? (raw as Record<string, boolean>)
		: undefined,
);

/** The rail over the page's stores, in the form the person chose; `form` asks for one whatever they chose. */
export function useRail(form?: "projects" | "threads"): Rail {
	const [chosen] = useStored(threadList);
	const asThreads = form === undefined ? chosen : form === "threads";
	const [scope, setScope] = useStored(threadScope);
	const index = useSessionIndex();
	const indexStore = useSessionIndexStore();
	const open = useOpenSessions();
	const live = useSyncExternalStore(open.subscribe, open.statuses);
	const [unreadIds] = useStored(unreadStore);
	const [folds, setFolds] = useStored(foldsStore);
	const [shown, setShown] = useState<Record<string, number>>({});
	const [held, setHeld] = useState<RailSession>();
	const { route } = usePlace();
	const selected = route.screen === "session" ? route.session : undefined;
	const unread = useMemo(() => new Set(unreadIds), [unreadIds]);
	const [kept] = useState(() => new KeptValues());
	const model = useMemo(() => {
		if (index.kind !== "ready") return undefined;
		const input = { sessions: index.sessions, live, unread, selected, folds, shown, held };
		if (asThreads) {
			// The clock is read whenever anything moves: a session settles by itself after days, not to the minute.
			const threads = railThreads({ ...input, scope: scope ?? undefined, now: Date.now() });
			threads.active = threads.active.map((row) => keptRow(row, kept));
			threads.settled.rows = threads.settled.rows.map((row) => keptRow(row, kept));
			kept.sweep();
			return { kind: "threads" as const, threads };
		}
		const recent = keptProject(railRecent(input), kept);
		const projects = railProjects(input).map((project) => keptProject(project, kept));
		kept.sweep();
		return { kind: "ready" as const, recent, projects };
	}, [index, live, unread, selected, folds, shown, held, asThreads, scope, kept]);
	const fold = useCallback(
		(cwd: string, folded: boolean) => setFolds({ ...foldsStore.read(), [cwd]: folded }),
		[setFolds],
	);
	const showMore = useCallback(
		(cwd: string) =>
			setShown((counts) => ({
				...counts,
				[cwd]: (counts[cwd] ?? (cwd === SETTLED ? SETTLED_PAGE : FIRST_PAGE)) + NEXT_PAGE,
			})),
		[],
	);
	// The same row again, as the list drew it since, keeps the place it was first held at.
	const hold = useCallback(
		(row: RailSession | undefined) => setHeld((was) => (was?.key === row?.key ? was : row)),
		[],
	);
	if (index.kind === "failed") return { kind: "failed", retry: indexStore.load };
	if (model === undefined) return { kind: "loading" };
	return model.kind === "threads" ? { ...model, setScope, fold, showMore, hold } : { ...model, fold, showMore, hold };
}

/** Keeps the unread marks current for the page's life: mount it once. */
export function UnreadHold() {
	const store = useSessionIndexStore();
	const { route } = usePlace();
	const shown = route.screen === "session" ? route.session : undefined;
	useEffect(() => {
		let before = store.read();
		const follow = () => {
			const after = store.read();
			const next = nextUnread(unreadStore.read(), before, after, shown);
			before = after;
			if (next !== unreadStore.read()) unreadStore.write([...next]);
		};
		follow();
		return store.subscribe(follow);
	}, [store, shown]);
	useEffect(() => (shown === undefined ? undefined : keepRead(shown)), [shown]);
	return null;
}
