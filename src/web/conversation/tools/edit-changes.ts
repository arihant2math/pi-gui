// An edit's changes as a diff: what changed in the file once the edit ran (pi's display diff: line numbers, context);
// before that, and when it failed, the replacements it asks for, as far as they are written. After Pi Roam's
// plugins/tools/coding-words.ts (`editChanges`).

import type { Call } from "../model/rows.ts";
import { resultDetail } from "./call-text.ts";
import type { DiffForm } from "./diff-lines.tsx";

/** An edit's changes: a diff's text and the form of its lines. */
export interface Changes {
	readonly code: string;
	readonly form: DiffForm;
}

/** `call`'s changes; none while it names no replacement. */
export function editChanges(call: Call): Changes | undefined {
	const diff = resultDetail(call, "diff");
	if (typeof diff === "string" && diff !== "") return { code: diff, form: "numbered" };
	const edits = editsOf(call);
	// A gap between two replacements, as pi's diff writes one between two hunks.
	return edits.length === 0 ? undefined : { code: edits.map(diffOf).join("\n ...\n"), form: "signed" };
}

/** One replacement of an edit; `newText` is absent while only the old text is written. */
interface Replacement {
	readonly oldText: string;
	readonly newText: string | undefined;
}

/**
 * An edit's replacements as pi's edit reads its arguments (`prepareEditArguments`): `edits` a list, one replacement,
 * or either as JSON text; a single `oldText` and `newText` after them (the older form).
 */
function editsOf(call: Call): readonly Replacement[] {
	const { edits, oldText, newText } = call.args;
	const given = typeof edits === "string" ? parsed(edits) : edits;
	const listed: readonly unknown[] = Array.isArray(given) ? given : given === undefined ? [] : [given];
	return [...listed, { oldText, newText }].flatMap((edit) => {
		if (typeof edit !== "object" || edit === null) return [];
		const { oldText: before, newText: after } = edit as { readonly oldText?: unknown; readonly newText?: unknown };
		if (typeof before !== "string") return [];
		return [{ oldText: before, newText: typeof after === "string" ? after : undefined }];
	});
}

/** JSON text's value, none when it isn't JSON (or not yet whole). */
function parsed(text: string): unknown {
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return undefined;
	}
}

/** A replacement as a diff's lines: its old lines removed, its new lines added; no line for no text. */
function diffOf(edit: Replacement): string {
	const lines = (text: string | undefined, sign: string) =>
		text === undefined || text === "" ? [] : text.split("\n").map((line) => `${sign}${line}`);
	return [...lines(edit.oldText, "-"), ...lines(edit.newText, "+")].join("\n");
}
