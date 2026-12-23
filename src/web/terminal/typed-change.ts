// From Pi Roam (apps/roam/plugins/terminals/typed-change.ts), without its touch key row's sticky modifiers.
//
// What typing into a terminal's hidden field did, as a terminal sees it. Pure: the field's controller
// (`keyboard-input.ts`) sends what this answers.

/** What a change of the field did: `deleted` characters before the cursor go (Backspaces), then `inserted` is typed. */
export type TypedChange = { readonly deleted: number; readonly inserted: string };

/**
 * What changing the field from `before` to `after` did. Everything from the first changed character is retyped, so a
 * correction of an earlier word works without moving the cursor. Characters are code points, as a line editor deletes
 * them; a newline is Enter (CR). Gboard correcting "teh" to "the ": 2 deleted, "he " inserted.
 */
export function typedChange(before: string, after: string): TypedChange {
	const old = [...before];
	const next = [...after];
	let same = 0;
	while (same < old.length && same < next.length && old[same] === next[same]) same++;
	return { deleted: old.length - same, inserted: next.slice(same).join("").replace(/\r?\n/g, "\r") };
}
