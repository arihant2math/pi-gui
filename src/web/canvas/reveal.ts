// Opening a pane for the agent: the pane comes forward in its group and the keyboard stays where the person types.
// The layout is edited where it is kept, so a session not on screen has the pane when it is next shown.

import { keepLayout, layoutOf } from "../panes/kept-layouts.ts";
import { paneId, withPaneOpen } from "../panes/session-layout.ts";
import { keptLayouts } from "../panes/use-session-layout.ts";

/** Show the pane of `kind` and `target` in `session`'s layout without giving it the focus. */
export function revealPane(session: string, kind: string, target: string | undefined): void {
	const kept = keptLayouts.read();
	const before = layoutOf(kept, session);
	const after = withPaneOpen(before, paneId(kind, target), undefined);
	if (after !== before) keptLayouts.write(keepLayout(kept, session, after));
}
