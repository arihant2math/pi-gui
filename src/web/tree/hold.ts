// What the tree's acts reach of a session that shows: its server, its place in the app, its panes, its composer and
// its main conversation as the page holds it now. The handlers mounted with the session's conversation publish it
// (`session-handlers.tsx`), so a slash command, a page of the command menu and the Tree pane, which stand elsewhere,
// act on the same session.

import type { RefObject } from "react";
import type { Router } from "../app/router.ts";
import type { ComposerHandle, ConversationState } from "../conversation/index.ts";
import type { Panes } from "../panes/panes.ts";
import type { Server } from "../transport/server.ts";
import type { TreeSettings } from "./settings.ts";

/** A showing session as the tree's acts reach it. */
export interface TreeHold {
	readonly session: string;
	readonly server: Server;
	readonly router: Router;
	readonly panes: Panes;
	readonly composer: RefObject<ComposerHandle | null>;
	/** The session's main conversation now. */
	state(): ConversationState;
	/** pi's settings of the tree now; its defaults until they are read. */
	settings(): TreeSettings;
}

const holds = new Map<string, TreeHold>();

/** Makes `hold` the one its session's acts go through, until the answer is called. */
export function publishHold(hold: TreeHold): () => void {
	holds.set(hold.session, hold);
	return () => {
		if (holds.get(hold.session) === hold) holds.delete(hold.session);
	};
}

/** The hold of `session` while its conversation shows. */
export function holdOf(session: string): TreeHold | undefined {
	return holds.get(session);
}
