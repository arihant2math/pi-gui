// Selecting an entry, step by step, as pi's tree does it: nothing for the leaf itself; pi's question when the move
// leaves a branch behind (unless `branchSummary.skipPrompt`); then the move, with its summary being written and
// cancellable; and a quiet line for how it ended when that isn't plain to see, until the conversation or the person
// goes on. The Tree pane and a message's "Edit and resend" both go through it; what it holds shows under the entry it
// is about. On a phone, where one pane shows at a time, a move ends in the conversation: the tree was the way there,
// and what is left to say is a notice.

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { SessionEntry } from "../../protocol/session.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { errorText, notify } from "../notices/notices.ts";
import { CONVERSATION, viewOf } from "../panes/session-layout.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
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
	/** Said while the leaf was `leafId`: it goes once the leaf moves. */
	| { kind: "note"; entryId: string; text: string; failed: boolean; leafId: string | null | undefined };

/** The steps of selecting an entry. */
export interface LeavingSteps {
	/** The move under way, if any, then the question or the note: at most one of each. */
	readonly asides: readonly Aside[];
	/** Selects `entry`: moves there, or asks first. */
	select(entry: SessionEntry): void;
	/** The answer to the question. */
	answer(leaving: Leaving): void;
	/** Takes the question or the note away. */
	dismiss(): void;
	/** Takes a note away, as the person goes on; a question stays until it is answered. */
	clearNote(): void;
	/** Stops the summary being written: nothing moves. */
	stopSummary(): void;
	/** Says `text` under entry `entryId`, as a failure's line when `failed`. */
	say(entryId: string, text: string, failed?: boolean): void;
}

/** The steps of selecting an entry of `session`; a message gone back to goes `into` the composer (`acts.ts`). */
export function useLeaving(session: string, into: "offer" | "insert"): LeavingSteps {
	const narrow = useNarrowViewport();
	const open = useOpenSessions();
	const [asides, setAsides] = useState<readonly Aside[]>([]);
	const leafNow = useCallback(() => open.read(session)?.conversations.get("main")?.leafId, [open, session]);
	// A question or a note takes the place of the last one; a move's line stays until the move ends.
	const show = useCallback(
		(...next: readonly Aside[]) => setAsides((now) => [...now.filter(({ kind }) => kind === "moving"), ...next]),
		[],
	);
	const say = useCallback(
		(entryId: string, text: string, failed = false) =>
			show({ kind: "note", entryId, text, failed, leafId: leafNow() }),
		[show, leafNow],
	);
	const clearNote = useCallback(
		() =>
			setAsides((now) =>
				now.some(({ kind }) => kind === "note") ? now.filter(({ kind }) => kind !== "note") : now,
			),
		[],
	);
	const moving = asides.find((aside) => aside.kind === "moving");
	const question = asides.find((aside) => aside.kind === "question");
	const note = asides.find((aside) => aside.kind === "note");
	// Read as whether the note is past, not as the leaf: every sent message has these steps, and none of them is to
	// render for each entry the agent writes.
	const past = useSyncExternalStore(open.subscribe, () => note !== undefined && note.leafId !== leafNow());
	if (past) clearNote();
	const move = useCallback(
		async (entryId: string, leaving: Leaving) => {
			const hold = holdOf(session);
			if (hold === undefined) return;
			setAsides([{ kind: "moving", entryId, summarizing: leaving.summarize }]);
			try {
				const moved = await navigate(hold, entryId, leaving, into);
				setAsides([]);
				if (moved.kind === "stopped") say(entryId, messages.summaryCancelled);
				else if (moved.kind === "refused") say(entryId, messages.navigationRefused);
				// On a phone the row is about to be hidden, and a line under it with it.
				else if (moved.offered === false && !narrow) say(entryId, messages.draftKept);
				if (moved.kind === "moved" && narrow) {
					const { kind, target } = viewOf(CONVERSATION);
					hold.panes.open(kind, target);
					if (moved.offered === false) notify("info", messages.draftKept);
				}
			} catch (error) {
				setAsides([]);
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
			if (summarizingBranch || moving?.summarizing) return say(entry.id, messages.busySummarizing);
			const left = leftBehind(tree, state.leafId, landingOf(entry));
			// Nothing left behind, nothing to summarize: pi's answer would change nothing.
			if (left > 0 && !hold.settings().skipPrompt) show({ kind: "question", entryId: entry.id });
			else void move(entry.id, { summarize: false });
		},
		[session, moving, show, say, move],
	);
	const answer = useCallback(
		(leaving: Leaving) => {
			if (question !== undefined) void move(question.entryId, leaving);
		},
		[question, move],
	);
	const dismiss = useCallback(() => show(), [show]);
	const stopSummary = useCallback(() => {
		const hold = holdOf(session);
		if (hold === undefined || moving === undefined) return;
		hold.server
			.call("session.abortWork", { session, what: "branchSummary" })
			.catch((error: unknown) => say(moving.entryId, errorText(error), true));
	}, [session, moving, say]);
	return useMemo(
		() => ({ asides, select, answer, dismiss, clearNote, stopSummary, say }),
		[asides, select, answer, dismiss, clearNote, stopSummary, say],
	);
}
