// What a built-in command acts through: the page's server and place and, in a session, that session's layout and
// state. A world is made where the page's contexts are (builtins.tsx) and handed to a command's `run`, which is a
// plain function; a slash command finds the world of the session it was typed in.

import type { ModelInfo } from "../../protocol/methods.ts";
import type { ConversationId } from "../../protocol/session.ts";
import type { Router } from "../app/router.ts";
import type { ConversationState } from "../conversation/index.ts";
import type { Panes } from "../panes/panes.ts";
import type { Server } from "../transport/server.ts";
import { messages } from "./messages.ts";

/** What a command of the page itself acts through. */
export interface PageWorld {
	server: Server;
	router: Router;
	/** The person's home folder, once known: paths are written short with it. */
	home(): string | undefined;
}

/** What a command of a session acts through. */
export interface SessionWorld extends PageWorld {
	session: string;
	panes: Panes;
	/** A conversation of the session as the page holds it now: the main one unless another is named. */
	state(conversation?: ConversationId): ConversationState | undefined;
	/** The models a person can choose, as far as they are read. */
	models(): readonly ModelInfo[];
}

const showing = new Map<string, SessionWorld>();

/** Makes `world` the one its session's slash commands run in, until the answer is called. */
export function showWorld(world: SessionWorld): () => void {
	showing.set(world.session, world);
	return () => {
		if (showing.get(world.session) === world) showing.delete(world.session);
	};
}

/** The world of a session that shows. */
export function worldOf(session: string): SessionWorld {
	const world = showing.get(session);
	if (world === undefined) throw new Error(messages.notShowing);
	return world;
}
