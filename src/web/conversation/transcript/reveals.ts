// The transcript's text reveal (Elanor's `TextReveal`): text arriving while the reader watches is written in letter by
// letter; text there before shows at once, as all text does with reduced motion. One `Reveals` per shown conversation
// keeps each text's handle by its key, so a row drawn again (scrolled back, the written answer become an entry) goes on
// where its reveal was. From Pi Roam's plugins/transcript/reveals.ts, over this transcript's rows.

import { TextReveal, type TextRevealFrom, type TextRevealHandle } from "@earendil-works/elanor-react";
import { reducedMotion } from "../../intro/motion.ts";
import type { Row } from "../model/rows.ts";

/** A text's reveal: its handle, and where it starts when no Root showed it yet. */
export interface Reveal {
	readonly handle: TextRevealHandle;
	readonly from: TextRevealFrom;
}

/** The reveals of one shown conversation's texts (see the file's head). */
export class Reveals {
	/** A handle whose text shows whole: what a row without a reveal of its own reads. */
	readonly whole: TextRevealHandle = TextReveal.createHandle({ revealed: true });
	/** The texts there as the transcript opened (`openedTexts`). */
	readonly #there: ReadonlySet<string>;
	readonly #reveals = new Map<string, Reveal>();
	/** The last of the rows last drawn. */
	#last: string | undefined;

	/** The reveals of a conversation whose texts `there` were there as it opened. */
	constructor(there: ReadonlySet<string>) {
		this.#there = there;
	}

	/**
	 * Text `key`'s reveal, made at its first ask: from its start, or, for a text there as the transcript opened, from
	 * what shows when its first Root mounts. With reduced motion it is revealed already: Elanor's reveal would keep the
	 * text unseen until all of it arrived, an empty space that grows.
	 */
	of(key: string): Reveal {
		let reveal = this.#reveals.get(key);
		if (reveal === undefined) {
			const handle = TextReveal.createHandle({ revealed: reducedMotion() });
			reveal = { handle, from: this.#there.has(key) ? "now" : "start" };
			this.#reveals.set(key, reveal);
		}
		return reveal;
	}

	/** Text `key`'s reveal if it has one: an answer is written in only when it came while the transcript showed. */
	kept(key: string): Reveal | undefined {
		return this.#reveals.get(key);
	}

	/**
	 * The rows the transcript is about to draw: an answer added at their end since the rows last drawn is written in,
	 * also one that came whole (a short answer in one update). When the last row drawn is gone, nothing is taken as
	 * new. Called while rendering: it only makes reveals, which asking twice leaves as they are.
	 */
	arrived(rows: readonly Row[]): void {
		const last = this.#last;
		if (last === undefined || last === rows.at(-1)?.key) return;
		let from = rows.length - 1;
		while (from >= 0 && rows[from]!.key !== last) from--;
		if (from < 0) return;
		for (const row of rows.slice(from + 1)) if (row.kind === "answer") this.of(row.key);
	}

	/** The rows the transcript drew: what `arrived` measures the next ones against. */
	drawn(rows: readonly Row[]): void {
		this.#last = rows.at(-1)?.key;
	}
}

/**
 * The texts there as the transcript opens on `rows`: the answer being written and the thoughts of the last run (the
 * one the agent may still work on).
 */
export function openedTexts(rows: readonly Row[]): ReadonlySet<string> {
	const there = new Set<string>();
	for (const row of rows.slice(-2)) {
		if (row.kind === "answer" && row.writing) there.add(row.key);
		if (row.kind === "thought") there.add(row.thought.id);
		if (row.kind === "run") for (const step of row.steps) if (step.kind === "thought") there.add(step.id);
	}
	return there;
}
