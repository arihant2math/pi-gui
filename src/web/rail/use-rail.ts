// Gathers what the rail's model is made from: the session list, what the page knows of its open sessions, the unread
// marks, the place, and the person's folds; and keeps the unread marks current while the list moves.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePlace } from "../app/router.ts";
import { stored, useStored } from "../kit/stored.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useSessionIndex, useSessionIndexStore } from "../stores/session-index.ts";
import { nextUnread, unread as unreadStore } from "../stores/unread.ts";
import { FIRST_PAGE, NEXT_PAGE, type RailProject, railProjects } from "./rail-model.ts";

/** The rail as its view draws it. */
export type Rail =
	| { kind: "loading" }
	| { kind: "failed"; retry(): void }
	| {
			kind: "ready";
			projects: RailProject[];
			/** Fold or open a project. */
			fold(cwd: string, folded: boolean): void;
			/** Show a project's next page of sessions. */
			showMore(cwd: string): void;
	  };

/** The folds the person set, by folder. */
const foldsStore = stored<Record<string, boolean>>("pi-gui.rail-folds", {}, (raw) =>
	typeof raw === "object" && raw !== null && Object.values(raw).every((value) => typeof value === "boolean")
		? (raw as Record<string, boolean>)
		: undefined,
);

/** The rail over the page's stores. */
export function useRail(): Rail {
	const index = useSessionIndex();
	const indexStore = useSessionIndexStore();
	const open = useOpenSessions();
	const live = useSyncExternalStore(open.subscribe, open.summaries);
	const [unreadIds] = useStored(unreadStore);
	const [folds, setFolds] = useStored(foldsStore);
	const [shown, setShown] = useState<Record<string, number>>({});
	// Read once: a project never folds itself while the person looks at it.
	const [now] = useState(() => Date.now());
	const { route } = usePlace();
	const selected = route.screen === "session" ? route.session : undefined;
	const unread = useMemo(() => new Set(unreadIds), [unreadIds]);
	const projects = useMemo(
		() =>
			index.kind === "ready"
				? railProjects({ sessions: index.sessions, live, unread, selected, folds, shown, now })
				: [],
		[index, live, unread, selected, folds, shown, now],
	);
	const fold = useCallback(
		(cwd: string, folded: boolean) => setFolds({ ...foldsStore.read(), [cwd]: folded }),
		[setFolds],
	);
	const showMore = useCallback(
		(cwd: string) => setShown((counts) => ({ ...counts, [cwd]: (counts[cwd] ?? FIRST_PAGE) + NEXT_PAGE })),
		[],
	);
	if (index.kind === "loading") return { kind: "loading" };
	if (index.kind === "failed") return { kind: "failed", retry: indexStore.load };
	return { kind: "ready", projects, fold, showMore };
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
	return null;
}
