// What the Terminals pane hands its parts (the list, the switcher, the empty state): the person's acts on the
// session's terminals, and what its lists show.

import type { PtyInfo } from "../../protocol/methods.ts";

/** What the pane's parts do with the session's terminals. */
export interface PaneControls {
	/** A terminal is being opened: New waits. */
	readonly pending: boolean;
	/** Opens a terminal where the session works; none while that isn't known. */
	readonly open: (() => void) | undefined;
	readonly show: (id: string) => void;
	/** Gives the keys to the terminal that shows. */
	readonly focus: () => void;
	/** Ends a terminal and takes it off the list; rejects when the server refuses. */
	readonly close: (id: string) => Promise<void>;
	/** Takes an ended terminal off the list. */
	readonly remove: (id: string) => void;
}

/** What the pane's lists of terminals show: the session's terminals and the one shown. */
export interface TerminalListProps {
	readonly controls: PaneControls;
	readonly rows: readonly PtyInfo[];
	readonly shown: PtyInfo;
}
