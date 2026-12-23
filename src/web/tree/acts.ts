// The tree's acts on a session, as pi's own tree, `/fork`, `/clone` and `/compact` do them: move the leaf (leaving a
// summary of the branch left behind, or none), start a new session before a message of the person's, copy the
// session at its position, compact its context. Plain functions over a session's hold.

import { hrefOf } from "../app/router.ts";
import { holdOf, type TreeHold } from "./hold.ts";
import { messages } from "./messages.ts";

/** How a move of the leaf ended. */
export type Moved =
	/** The leaf moved. `offered`: whether the message gone back to was put into the composer; `undefined` for none. */
	| { kind: "moved"; offered: boolean | undefined }
	/** The person stopped the summary: nothing moved. */
	| { kind: "stopped" }
	/** An extension refused: nothing moved. */
	| { kind: "refused" };

/** How the leaf is to move: with a summary of the branch left behind, written to `instructions` where given. */
export interface Leaving {
	summarize: boolean;
	instructions?: string;
}

/**
 * Moves the leaf to entry `entryId` as pi's tree does. A message gone back to is put into the composer: into an
 * empty one as pi's editor takes it (`offer`), or in front of what is written (`insert`), for an act that asks to
 * edit it.
 */
export async function navigate(
	hold: TreeHold,
	entryId: string,
	leaving: Leaving,
	into: "offer" | "insert" = "offer",
): Promise<Moved> {
	const { session, server, composer } = hold;
	const instructions = leaving.summarize ? leaving.instructions?.trim() || undefined : undefined;
	const result = await server.call("session.navigate", {
		session,
		entryId,
		summarize: leaving.summarize,
		instructions,
	});
	if (result.aborted) return { kind: "stopped" };
	if (result.cancelled) return { kind: "refused" };
	const text = result.editorText;
	if (text === undefined || text === "") return { kind: "moved", offered: undefined };
	if (into === "insert") {
		composer.current?.insert(text);
		return { kind: "moved", offered: true };
	}
	return { kind: "moved", offered: composer.current?.offer(text) ?? false };
}

/** What a new session's composer starts with, by session, until its conversation shows and takes it. */
const drafts = new Map<string, string>();

/** Takes the text waiting for `session`'s composer, if any. */
export function takeDraft(session: string): string | undefined {
	const text = drafts.get(session);
	drafts.delete(session);
	return text;
}

/** Goes to the session a fork or a clone made, its composer starting with `text`. */
function goTo(hold: TreeHold, session: string, text: string | undefined): void {
	if (text !== undefined && text !== "") {
		// The page follows a replaced session at once: its conversation may show before the fork's answer is here.
		const composer = holdOf(session)?.composer.current;
		if (composer === undefined || composer === null) drafts.set(session, text);
		else composer.offer(text);
	}
	const { route } = hold.router.place();
	// The page follows a session its host replaced by itself; from elsewhere, this goes there.
	if (route.screen !== "session" || route.session !== session) {
		hold.router.go(hrefOf({ screen: "session", session }));
	}
}

/** Why `hold`'s session can't be forked or cloned now, in a sentence; `undefined` when it can. */
export function cantFork(hold: TreeHold): string | undefined {
	const state = hold.state();
	if (!state.live) return messages.notLive;
	// pi writes a session's file with its first answer: before that there is nothing to start another one from.
	return state.file === undefined ? messages.notSaved : undefined;
}

/**
 * Starts a new session that ends just before the person's message `entryId`, puts that message into its composer
 * and goes there, as pi's `/fork`. Answers false when an extension refused.
 */
export async function forkBefore(hold: TreeHold, entryId: string): Promise<boolean> {
	const refusal = cantFork(hold);
	if (refusal !== undefined) throw new Error(refusal);
	const { session, server } = hold;
	const forked = await server.call("session.fork", { session, entryId, position: "before" });
	if (forked.cancelled || forked.session === undefined) return false;
	goTo(hold, forked.session, forked.editorText);
	return true;
}

/** Copies the session at its current position into a new one and goes there, as pi's `/clone`. */
export async function clone(hold: TreeHold): Promise<boolean> {
	const { leafId } = hold.state();
	if (leafId === null) throw new Error(messages.nothingToClone);
	const refusal = cantFork(hold);
	if (refusal !== undefined) throw new Error(refusal);
	const { session, server } = hold;
	const cloned = await server.call("session.fork", { session, entryId: leafId, position: "at" });
	if (cloned.cancelled || cloned.session === undefined) return false;
	goTo(hold, cloned.session, undefined);
	return true;
}

/**
 * Compacts the context, to `instructions` where given, as pi's `/compact`: a run going on is stopped first. How it
 * went shows in the transcript, where it happened.
 */
export async function compact(hold: TreeHold, instructions: string | undefined): Promise<void> {
	const { session, server } = hold;
	await server.call("session.compact", { session, instructions: instructions?.trim() || undefined });
}
