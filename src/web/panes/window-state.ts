// What this window shows of a session, as the agent's `gui_state` reads it: asked when the agent wants to know and
// answered from the grid on screen, which says here that it is. A window shows one session at a time.

import type { PaneState, WindowState } from "../../protocol/session.ts";

/** The grid on screen: its session, and its panes as they are when asked. */
let shown: { session: string; panes: () => PaneState[] } | undefined;

/** Says that the grid of `session` is on screen, `panes` answering its panes, until the function answered is called. */
export function showGrid(session: string, panes: () => PaneState[]): () => void {
	const grid = { session, panes };
	shown = grid;
	return () => {
		if (shown === grid) shown = undefined;
	};
}

/** What this window shows of `session` now; `null` while another session, or none, is on its screen. */
export function windowState(session: string): WindowState | null {
	if (shown?.session !== session) return null;
	return { visible: document.visibilityState === "visible", focused: document.hasFocus(), panes: shown.panes() };
}
