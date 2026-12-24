// The rows of the Keyboard shortcuts section, as pure functions of plain inputs: every command with its keys in
// effect (pi's `keybindings.json` over its defaults, as the commands registry reads them), the fixed keys of the
// message field, and the keys the open session's extensions bound; in groups by area; and which of them a search
// shows, by a command's title or by a key pressed.

import type { Command } from "../../commands/commands.ts";
import { isControlCopy } from "../../commands/copy-key.ts";
import { type Pressed, stepMatches } from "../../commands/key-events.ts";
import { type KeySteps, parseKey } from "../../commands/key-names.ts";
import { AREAS, type Area, areaOf } from "./areas.ts";
import { FIXED_KEYS } from "./fixed-keys.ts";
import { messages } from "./messages.ts";

/** One row: what the keys do, and the keys; none for a command no key runs. */
export interface KeyRow {
	id: string;
	title: string;
	/** Where the keys apply, when that isn't everywhere. */
	description?: string;
	keys: KeySteps[];
}

/** The rows of one area. */
export interface KeyGroup {
	area: Area;
	rows: KeyRow[];
}

/** A key an extension bound, as pi writes keys. */
export interface ExtensionShortcut {
	key: string;
	description: string | undefined;
}

/** What the list is searched by: words of a title, or a key pressed (none yet: everything shows). */
export type KeySearch = { kind: "text"; text: string } | { kind: "press"; pressed: Pressed | undefined };

/** `keys` as written, read; one that doesn't read as a key is left out, as the page's key listener leaves it. */
function parsed(keys: readonly string[]): KeySteps[] {
	return keys.flatMap((text) => {
		const key = parseKey(text);
		return key.kind === "key" ? [key.steps] : [];
	});
}

/**
 * Every row by area, the areas in their order, one without rows left out. `piKeys` is pi's key for each of its
 * actions; `shortcuts` the open session's extension keys, none without an open session; `apple` whether this device
 * is Apple's: elsewhere Control+C stays Copy, so it is no key of Clear message.
 */
export function keyGroups(
	commands: readonly Command[],
	piKeys: Readonly<Record<string, string[]>>,
	shortcuts: readonly ExtensionShortcut[] | undefined,
	apple: boolean,
): KeyGroup[] {
	const rows = new Map<Area, KeyRow[]>(AREAS.map((area) => [area, []]));
	for (const { id, title, keys } of commands) {
		const bound = parsed(piKeys[id] ?? keys ?? []);
		const works = id === "app.clear" ? bound.filter((steps) => !isControlCopy(steps, apple)) : bound;
		rows.get(areaOf(id))?.push({ id, title, keys: works });
	}
	for (const { id, title, description, keys } of FIXED_KEYS)
		rows.get("writing")?.push({ id, title, description, keys: parsed(keys) });
	for (const { key, description } of shortcuts ?? [])
		rows.get("extensions")?.push({
			id: `extension ${key}`,
			title: description ?? messages.extensionShortcut,
			keys: parsed([key]),
		});
	return [...rows].flatMap(([area, list]) => (list.length === 0 ? [] : [{ area, rows: list }]));
}

/** Whether `title` has every word of `text`, whatever their case. */
function hasWords(title: string, text: string): boolean {
	const lower = title.toLowerCase();
	return text
		.toLowerCase()
		.split(/\s+/)
		.every((word) => lower.includes(word));
}

/** Whether `pressed` is one of `row`'s keys on this device, or the first step of one. */
function onPress(row: KeyRow, pressed: Pressed, apple: boolean): boolean {
	return row.keys.some((steps) => stepMatches(steps[0], pressed, apple));
}

/** The groups a search shows: each with its rows that match, one with none left out. */
export function searchedGroups(groups: readonly KeyGroup[], search: KeySearch, apple: boolean): KeyGroup[] {
	const shows = (row: KeyRow) =>
		search.kind === "text"
			? hasWords(row.title, search.text)
			: search.pressed === undefined || onPress(row, search.pressed, apple);
	return groups.flatMap((group) => {
		const rows = group.rows.filter(shows);
		return rows.length === 0 ? [] : [{ area: group.area, rows }];
	});
}
