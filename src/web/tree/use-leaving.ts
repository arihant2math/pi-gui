// Selecting an entry, step by step, as pi's tree does it: nothing for the leaf itself; pi's question when the move
// leaves a branch behind (unless `branchSummary.skipPrompt`); then the move, with its summary being written and
// cancellable; and a quiet line for how it ended when that isn't plain to see. The Tree pane and a message's "Edit
// and resend" both go through it; what it holds shows under the entry it is about. On a phone, where one pane shows at
// a time, a move ends in the conversation: the tree was the way there.

import { useCallback, useMemo, useState } from "react";
import type { SessionEntry } from "../../protocol/session.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { errorText } from "../notices/notices.ts";
import { CONVERSATION, viewOf } from "../panes/session-layout.ts";
import { type Leaving, navigate } from "./acts.ts";
import { holdOf } from "./hold.ts";
import { messages } from "./messages.ts";
import { isHere, landingOf, leftBehind } from "./model/moves.ts";
import { treeOf } from "./model/nodes.ts";

/** What shows under an entry while something about it is going on or was just said. */
export type Aside =
	/** pi's question: summarize the branch being left? */
	| { kind: "question"; entryId: string }
	/** The move is under way; `summarizing` while its summary is written. */
	| { kind: "moving"; entryId: string; summarizing: boolean }
	| { kind: "note"; entryId: string; text: string; failed: boolean };

/** The steps of selecting an entry. */
export interface LeavingSteps {
	readonly aside: Aside | undefined;
	/** Selects `entry`: moves there, or asks first. */
	select(entry: SessionEntry): void;
	/** The answer to the question. */
	answer(leaving: Leaving): void;
	/** Takes the question or the note away. */
	dismiss(): void;
	/** Stops the summary being written: nothing moves. */
	stopSummary(): void;
	/** Says `text` under entry `entryId`, as a failure's line when `failed`. */
	say(entryId: string, text: string, failed?: boolean): void;
}

/** The steps of selecting an entry of `session`; a message gone back to goes `into` the composer (`acts.ts`). */
export function useLeaving(session: string, into: "offer" | "insert"): LeavingSteps {
	const narrow = useNarrowViewport();
	const [aside, setAside] = useState<Aside>();
	const say = useCallback(
		(entryId: string, text: string, failed = false) => setAside({ kind: "note", entryId, text, failed }),
		[],
	);
	const move = useCallback(
		async (entryId: string, leaving: Leaving) => {
			const hold = holdOf(session);
			if (hold === undefined) return;
			setAside({ kind: "moving", entryId, summarizing: leaving.summarize });
			try {
				const moved = await navigate(hold, entryId, leaving, into);
				if (moved.kind === "stopped") say(entryId, messages.summaryCancelled);
				else if (moved.kind === "refused") say(entryId, messages.navigationRefused);
				else if (moved.offered === false) say(entryId, messages.draftKept);
				else setAside(undefined);
				if (moved.kind === "moved" && narrow) {
					const { kind, target } = viewOf(CONVERSATION);
					hold.panes.open(kind, target);
				}
			} catch (error) {
				say(entryId, errorText(error), true);
			}
		},
		[session, into, say, narrow],
	);
	const select = useCallback(
		(entry: SessionEntry) => {
			const hold = holdOf(session);
			if (hold === undefined) return;
			const state = hold.state();
			const { compacting, summarizingBranch } = state.session.activity;
			if (!state.live) return say(entry.id, messages.notLive);
			const tree = treeOf(state.entries);
			if (isHere(tree, entry, state.leafId)) return say(entry.id, messages.alreadyHere);
			// pi refuses to move while it compacts or writes a branch's summary.
			if (compacting !== undefined) return say(entry.id, messages.busyCompacting);
			if (summarizingBranch) return say(entry.id, messages.busySummarizing);
			const left = leftBehind(tree, state.leafId, landingOf(entry));
			// Nothing left behind, nothing to summarize: pi's answer would change nothing.
			if (left > 0 && !hold.settings().skipPrompt) setAside({ kind: "question", entryId: entry.id });
			else void move(entry.id, { summarize: false });
		},
		[session, say, move],
	);
	const answer = useCallback(
		(leaving: Leaving) => {
			if (aside?.kind === "question") void move(aside.entryId, leaving);
		},
		[aside, move],
	);
	const dismiss = useCallback(() => setAside((now) => (now?.kind === "moving" ? now : undefined)), []);
	const stopSummary = useCallback(() => {
		const hold = holdOf(session);
		if (hold === undefined || aside?.kind !== "moving") return;
		hold.server
			.call("session.abortWork", { session, what: "branchSummary" })
			.catch((error: unknown) => say(aside.entryId, errorText(error), true));
	}, [session, aside, say]);
	return useMemo(
		() => ({ aside, select, answer, dismiss, stopSummary, say }),
		[aside, select, answer, dismiss, stopSummary, say],
	);
}
