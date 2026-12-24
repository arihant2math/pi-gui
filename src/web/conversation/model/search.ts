// Find in conversation: which rows hold what the person looks for. Over the rows' own text (a message, an answer, a
// thought where it is a row, a call's arguments and what it gave, a summary, a command and its output), not over what
// is drawn: the list draws a window of its rows, and a run's calls stand behind one line.

import { plainText } from "./plain-text.ts";
import type { Call, Row, Step } from "./rows.ts";

const texts = new WeakMap<Row, string>();

/** The keys of the rows of `rows` that hold `query`, in order; letter case is ignored, as is an empty query. */
export function matchingRows(rows: readonly Row[], query: string): readonly string[] {
	const wanted = query.toLocaleLowerCase();
	if (wanted.trim() === "") return [];
	return rows.filter((row) => searchedText(row).includes(wanted)).map((row) => row.key);
}

/** What Find reads of `row`, in lower case. Kept per row: an unchanged row is the same object. */
function searchedText(row: Row): string {
	let text = texts.get(row);
	if (text === undefined) {
		text = rowText(row).toLocaleLowerCase();
		texts.set(row, text);
	}
	return text;
}

function rowText(row: Row): string {
	switch (row.kind) {
		case "user":
		case "answer":
		case "custom":
		case "queued":
			return row.text;
		case "run":
			return row.steps.map(stepText).join("\n");
		case "thought":
			return row.thought.text;
		case "step":
			return callText(row.call);
		case "marker":
			return row.marker.type === "compacted" || row.marker.type === "branch" ? row.marker.summary : "";
		case "bash":
			return `${row.command ?? ""}\n${row.output}`;
		case "failed":
			return row.message ?? "";
		case "retry":
			return row.retry.error;
		default:
			// The edge, a live marker and a notice say the page's own words.
			return "";
	}
}

/** A step's text: a call's, a note's; a thought inside a run's line isn't shown, so it isn't read. */
function stepText(step: Step): string {
	return step.kind === "call" ? callText(step) : step.kind === "note" ? step.text : "";
}

/** A call's text: every text among its arguments, what it gave, and the same of the calls it made. */
function callText(call: Call): string {
	const parts: string[] = [];
	const gather = (value: unknown) => {
		if (typeof value === "string") parts.push(value);
		else if (typeof value === "object" && value !== null) Object.values(value).forEach(gather);
	};
	gather(call.args);
	for (const part of call.content) if (part.type === "text") parts.push(plainText(part.text));
	for (const nested of call.nested) parts.push(callText(nested));
	return parts.join("\n");
}
