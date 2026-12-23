// What a conversation view shows, published for the Steps pane beside it, and which run that pane shows, published for
// the run's line. A pane is given only its session and a target; the rows come from here.

import { useSyncExternalStore } from "react";
import type { ConversationId } from "../../../protocol/session.ts";
import type { Row, Step } from "../model/rows.ts";

/** What a conversation view publishes. */
export interface Shown {
	readonly rows: readonly Row[];
	readonly cwd: string;
}

const shown = new Map<string, Shown>();
const targets = new Map<string, string>();
const listeners = new Set<() => void>();

function changed(): void {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** The Steps pane's target for a run (its first step's id) of a conversation. */
export function stepsTarget(conversation: ConversationId, run: string): string {
	return `${conversation} ${run}`;
}

/** Publishes what the view of a conversation shows now. */
export function publishShown(session: string, conversation: ConversationId, value: Shown): void {
	shown.set(`${session} ${conversation}`, value);
	changed();
}

/** Takes back what a conversation's view published: it is gone. */
export function unpublishShown(session: string, conversation: ConversationId): void {
	shown.delete(`${session} ${conversation}`);
	changed();
}

/** Says which target the session's Steps pane shows; `undefined` once it shows none. */
export function publishStepsTarget(session: string, target: string | undefined): void {
	if (target === undefined) targets.delete(session);
	else targets.set(session, target);
	changed();
}

/** The target the session's Steps pane shows now. */
export function shownStepsTarget(session: string): string | undefined {
	return targets.get(session);
}

/** Whether the session's Steps pane shows `run` of `conversation`. */
export function useRunShown(session: string, conversation: ConversationId, run: string | undefined): boolean {
	return useSyncExternalStore(
		subscribe,
		() => run !== undefined && targets.get(session) === stepsTarget(conversation, run),
	);
}

/** The steps a target names, and whether the agent works on them now; `undefined` when its view shows no such run. */
export interface TargetSteps {
	readonly steps: readonly Step[];
	readonly going: boolean;
	readonly cwd: string;
}

let kept: { rows: readonly Row[]; target: string; value: TargetSteps | undefined } | undefined;

/** The steps the Steps pane's `target` names, following the conversation's view. */
export function useTargetSteps(session: string, target: string | undefined): TargetSteps | undefined {
	return useSyncExternalStore(subscribe, () => {
		if (target === undefined) return undefined;
		const space = target.indexOf(" ");
		const view = shown.get(`${session} ${target.slice(0, space)}`);
		if (view === undefined) return undefined;
		// The same answer while the rows are the same, as an external store's read must be.
		if (kept?.rows === view.rows && kept.target === target) return kept.value;
		const value = stepsOf(view, target.slice(space + 1));
		kept = { rows: view.rows, target, value };
		return value;
	});
}

/** The run `id` names among the rows: a run's line, or at a detail level without lines a call's or a thought's row. */
function stepsOf(view: Shown, id: string): TargetSteps | undefined {
	for (const row of view.rows) {
		if (row.kind === "run" && row.id === id) return { steps: row.steps, going: row.going, cwd: view.cwd };
		if (row.kind === "step" && row.call.id === id) {
			const going = row.call.status === "running" || row.call.status === "writing";
			return { steps: [row.call], going, cwd: view.cwd };
		}
		if (row.kind === "thought" && row.thought.id === id) {
			return { steps: [row.thought], going: row.thought.writing, cwd: view.cwd };
		}
	}
	return undefined;
}
