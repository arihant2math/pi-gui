// A form's answers while the person writes them, and the value the agent gets once every question has one.

import type { FormQuestion } from "../../protocol/session.ts";

/** What the person has entered for one question. */
export interface Draft {
	/** The text typed: a text question's answer, or a choice's own answer under "Other". */
	text: string;
	/** The choices picked: an option by `optionValue` of its index, and `OTHER`. */
	chosen: readonly string[];
}

/** The drafts of a form's questions by question id; a question nothing was entered for has none. */
export type Drafts = Readonly<Record<string, Draft>>;

/** The choice "Other" among a draft's `chosen`. */
export const OTHER = "other";

const EMPTY: Draft = { text: "", chosen: [] };

/** The option at `index` among a draft's `chosen`: its place, since two options may share a label. */
export function optionValue(index: number): string {
	return String(index);
}

/** A question's draft; an empty one before anything is entered. */
export function draftOf(drafts: Drafts, question: string): Draft {
	return drafts[question] ?? EMPTY;
}

/**
 * The form's value by question id: a text question's text, a choice's label (the labels in the options' order where
 * several may be picked), the text under "Other" in place of that choice. `undefined` while a question has no answer:
 * no text, nothing picked, or "Other" picked without a text.
 */
export function formAnswer(
	questions: readonly FormQuestion[],
	drafts: Drafts,
): Record<string, string | string[]> | undefined {
	const value: Record<string, string | string[]> = {};
	for (const question of questions) {
		const answer = answerOf(question, draftOf(drafts, question.id));
		if (answer === undefined) return undefined;
		value[question.id] = answer;
	}
	return value;
}

function answerOf(question: FormQuestion, draft: Draft): string | string[] | undefined {
	const text = draft.text.trim();
	if (question.kind === "text") return text === "" ? undefined : text;
	const other = draft.chosen.includes(OTHER);
	if (other && text === "") return undefined;
	const labels = question.options
		.filter((_, index) => draft.chosen.includes(optionValue(index)))
		.map((option) => option.label);
	if (other) labels.push(text);
	if (labels.length === 0) return undefined;
	return question.multiple ? labels : labels[0];
}
