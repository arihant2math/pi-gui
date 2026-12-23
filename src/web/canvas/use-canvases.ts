// A session's canvases as the page holds them: read from the main conversation's state, and the same list until a
// canvas changes, so a streaming answer redraws nothing that shows them.

import { useMemo, useSyncExternalStore } from "react";
import type { Canvas } from "../../protocol/session.ts";
import type { PaneTarget } from "../panes/panes.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";

const NONE: readonly Canvas[] = [];

/** The canvases of `session`, in the order they were first shown; `undefined` until the session's host has said. */
export function useCanvases(session: string): readonly Canvas[] | undefined {
	const store = useOpenSessions();
	return useSyncExternalStore(store.subscribe, () => {
		const main = store.read(session)?.conversations.get("main");
		// The snapshot read from the file knows of no canvas: only the host does.
		return main?.live ? main.session.canvases : undefined;
	});
}

/** The session's canvases as the pane grid names them: one pane each, titled by the canvas's title. */
export function useCanvasTargets(session: string): readonly PaneTarget[] {
	const canvases = useCanvases(session) ?? NONE;
	return useMemo(() => canvases.map(({ id, title }) => ({ target: id, title })), [canvases]);
}
