// What the cards of the file tools (read, write, edit) share: the path a call names as its words show it, its
// file's language, and the common failures in the card's words. After Pi Roam's plugins/tools/coding-words.ts.

import { codeLanguage } from "../../kit/code/code-language.ts";
import type { Call } from "../model/rows.ts";
import { errorText, firstLine, stringArg } from "./call-text.ts";
import type { CallPlace, Label, LabelKind } from "./card.ts";
import { messages } from "./messages.ts";
import { shownPath } from "./paths.ts";

/** The file a call acts on: its `path` argument, none when empty. */
export function pathOf(call: Call): string | undefined {
	return stringArg(call, "path") || undefined;
}

/** The language of the file a call acts on, by its name; none without a path. */
export function fileLanguage(call: Call): string | undefined {
	const path = pathOf(call);
	return path === undefined ? undefined : codeLanguage(path);
}

/** A file tool's label: `verb` and the file's path as shown from `place`; `unnamed` for a call that names no file. */
export function fileLabel(call: Call, place: CallPlace, kind: LabelKind, verb: string, unnamed: string): Label {
	const path = pathOf(call);
	return path === undefined ? { kind, verb: unnamed } : { kind, verb, object: shownPath(path, place.cwd) };
}

/**
 * The errors a file tool fails with, said in the card's words with the call's path. As pi words them: a read's or a
 * write's error starts with the system's code (`ENOENT: no such file or directory, access '…'`); an edit's ends with
 * it (`Could not edit file: a.ts. Error code: ENOENT.`). Matched there only, never in the rest (a path may hold
 * `ENOENT`).
 */
const FILE_ERRORS: readonly { readonly match: RegExp; readonly words: (path: string) => string }[] = [
	{ match: /^ENOENT:|\bError code: ENOENT\.$/, words: messages.noSuchFile },
	{ match: /^E(ACCES|PERM):|\bError code: E(ACCES|PERM)\.$/, words: messages.noPermission },
	{ match: /^EISDIR:|\bError code: EISDIR\.$/, words: messages.isFolder },
];

/** A failed file tool's line: a known error in the card's words with the file's path, else its error's first line. */
export function fileFailure(call: Call, place: CallPlace): string | undefined {
	const error = errorText(call);
	const path = pathOf(call);
	if (error === undefined) return undefined;
	const known = path === undefined ? undefined : FILE_ERRORS.find((each) => each.match.test(error));
	return known === undefined ? firstLine(error) : known.words(shownPath(path!, place.cwd));
}
