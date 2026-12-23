// A tool's card: its words on a run's line and in the Steps pane, and what its step shows opened there. A tool gets
// its card in a file of its own that calls `defineToolCard`, imported once by `cards.ts`. After Pi Roam's `ToolCard`
// (plugins/transcript/contract.web.ts).

import type { ComponentType } from "react";
import type { Call } from "../model/rows.ts";

/** What kind of action a call is, which picks its icon. */
export type LabelKind = "command" | "search" | "read" | "edit" | "script" | "agent" | "file" | "web" | "tool";

/** A call's words: its verb and what it acts on. */
export interface Label {
	kind: LabelKind;
	/** "Ran", "Running", "Read": medium weight. */
	verb: string;
	/** What the call acts on: a command, a path, a pattern. */
	object?: string;
	/** The object is code (a command, a pattern) and takes the code typeface. */
	code?: boolean;
	/** A quiet extra after a middle dot: "12 calls". */
	extra?: string;
}

/** Where a call was made: the session, and the folder its conversation works in (paths are shown relative to it). */
export interface CallPlace {
	session: string;
	cwd: string;
}

/** What a card's detail is given. */
export interface ToolCardCall {
	call: Call;
	place: CallPlace;
}

/** What a card's `result` is given: the calls of one turn whose cards share it, in the order they were made. */
export interface ToolCardResults {
	calls: readonly Call[];
	place: CallPlace;
}

/** A tool's card. Every part but `describe` is optional. */
export interface ToolCard {
	/** The call's words once it is over, in the past tense: "Ran npm test". */
	describe(call: Call, place: CallPlace): Label;
	/** Its words while it runs or is written: "Running npm test". Left out: `describe`'s. */
	running?(call: Call, place: CallPlace): Label;
	/** Its step's second line in the Steps pane: what came of it or what it was given ("Lines 3–20"). */
	description?(call: Call, place: CallPlace): string | undefined;
	/** A short word for how it failed: "exit 1". Left out: "failed". */
	failure?(call: Call): string | undefined;
	/** Its calls' part of a run's summary: "Ran 4 commands", or "ran 4 commands" after another part. */
	summary?(count: number, place: "first" | "later"): string;
	/** What its step shows opened in the Steps pane. Left out: its arguments and its output as code. */
	detail?: ComponentType<ToolCardCall>;
	/** A control at the end of its line among a script's calls, for a call that left something to open. */
	action?: ComponentType<ToolCardCall>;
	/**
	 * Tools of one family speak for a script that calls only them: its line reads as its newest call's ("Showed
	 * Release plan"), never "Ran a script".
	 */
	family?: string;
	/**
	 * What its finished calls of a turn left for the reader, under the turn's answer: something to open again. Cards
	 * that share one are drawn once, with the calls of all of them; it draws nothing where nothing is left.
	 */
	result?: ComponentType<ToolCardResults>;
}

const cards = new Map<string, ToolCard>();

/** Gives tool `tool`'s calls the card `card`. Call it once per tool, at a module's top level. */
export function defineToolCard(tool: string, card: ToolCard): void {
	cards.set(tool, card);
}

/** The card registered for `tool`. */
export function registeredCard(tool: string): ToolCard | undefined {
	return cards.get(tool);
}
