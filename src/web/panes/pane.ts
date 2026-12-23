// A pane as the grid draws it: what its tab says, whether it may close, and its content.

import type { ComponentType, ReactNode } from "react";
import type { PaneId } from "./tree.ts";

/** One pane of the grid. */
export interface Pane {
	readonly pane: PaneId;
	/** Its tab's title, and its chip's on a phone. */
	readonly title: string;
	/** Before the title on its tab; none: the title alone. */
	readonly icon?: ComponentType;
	readonly closable: boolean;
	/** Stays mounted, hidden, while another pane shows in its place. */
	readonly keepMounted: boolean;
	readonly content: ReactNode;
}

/** The grid's panes by id: every pane of its tree has one. */
export type PanesById = ReadonlyMap<PaneId, Pane>;
