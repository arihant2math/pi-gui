// What the composer's lists at the caret offer, as plain data: files after `@`, commands after `/` at the very
// start, a command's arguments after `/name `. A pick writes the item's text where the trigger and its query stood.

import type { CommandInfo } from "../../../protocol/session.ts";
import { folded, scoreOf } from "./footer/search.ts";
import { messages } from "./messages.ts";
import type { SlashCommand } from "./slash-commands.ts";

/** One row of the list. */
export interface SuggestionItem {
	readonly key: string;
	readonly kind: "file" | "folder" | "command" | "argument";
	readonly label: string;
	readonly hint: string | undefined;
	/** What a pick writes in place of the trigger and its query. */
	readonly insert: string;
	/** The query that names this item whole: Enter on it then picks and sends at once. None for a path. */
	readonly typed: string | undefined;
	/** The list stays open on it after a pick (a folder's entries follow). */
	readonly goesOn: boolean;
}

/** A found path as an item: its name, the folder it is in as the hint, `@path` written, quoted when it has spaces. */
export function fileItem({ path, folder }: { path: string; folder: boolean }): SuggestionItem {
	const cut = path.lastIndexOf("/");
	const spaced = /\s/.test(path);
	// A folder goes on into its entries, which a quoted path can't: the query ends at a space.
	const goesOn = folder && !spaced;
	return {
		key: path,
		kind: folder ? "folder" : "file",
		label: path.slice(cut + 1),
		hint: cut === -1 ? undefined : path.slice(0, cut),
		insert: spaced ? `@"${path}"` : goesOn ? `@${path}/` : `@${path}`,
		typed: undefined,
		goesOn,
	};
}

/**
 * The commands `query` (what is typed after the slash) finds, best first: the built-in ones, then the session's
 * (extension commands, prompt templates, skills) that no built-in one hides; all of them, in that order, for an
 * empty query.
 */
export function commandItems(
	query: string,
	builtIn: readonly SlashCommand[],
	session: readonly CommandInfo[],
): SuggestionItem[] {
	const names = new Set(builtIn.map((command) => command.name));
	const commands = [
		...builtIn.map(({ name, description, argumentHint }) => ({ name, description, argumentHint })),
		...session.filter((command) => !names.has(command.name)),
	];
	const word = folded(query);
	const found = commands.flatMap((command, at) => {
		const score = word === "" ? at : scoreOf({ text: word }, folded(command.name));
		return score === Infinity ? [] : [{ command, score }];
	});
	// The stable sort keeps the order above for ties.
	found.sort((a, b) => a.score - b.score);
	return found.map(({ command }) => ({
		key: command.name,
		kind: "command",
		label: `/${command.name}`,
		hint: messages.commandHint(command.argumentHint, command.description) || undefined,
		insert: `/${command.name}`,
		typed: command.name,
		goesOn: false,
	}));
}

/** A completion of command `name`'s argument as an item. */
export function argumentItem(
	name: string,
	completion: { value: string; label?: string; description?: string | undefined },
): SuggestionItem {
	return {
		key: completion.value,
		kind: "argument",
		label: completion.label ?? completion.value,
		hint: completion.description,
		insert: `/${name} ${completion.value}`,
		typed: `${name} ${completion.value}`,
		goesOn: false,
	};
}

/** A `/` query taken apart once a space is typed: the command's name and what is typed of its argument. */
export function argumentQuery(query: string): { name: string; prefix: string } | undefined {
	const space = query.indexOf(" ");
	return space === -1 ? undefined : { name: query.slice(0, space), prefix: query.slice(space + 1) };
}
