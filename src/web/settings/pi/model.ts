// The rules of the General section, as pure functions over what `settings.json` holds: which value a row shows and
// where it comes from, which control it takes in each scope, what a typed text means, and which rows a search finds.
//
// pi merges two files: the person's (Global) and a trusted project's, key by key, the project's winning. Global's
// rows show and change the person's file. A project's rows show what holds in the project and change the project's
// file; there every control can also give the setting back to Global, which takes the project's own value away.

import { messages } from "./messages.ts";
import type { Setting, Value } from "./settings.ts";

/** Which file a row changes. */
export type Scope = "global" | "project";

/** What each file holds, as `global.settings` answers it. */
export interface Layers {
	global: Record<string, unknown>;
	project: Record<string, unknown>;
}

/** Where the value a row shows comes from. */
export type Origin = "project" | "global" | "default";

/** One value a pick offers; `value: null` takes the scope's own value away. */
export interface PickOption {
	id: string;
	label: string;
	value: Value | null;
}

/** The control a row draws, with what it shows now. */
export type RowControl =
	| { kind: "switch"; checked: boolean }
	/** Every value in sight (a segmented control), or behind a press (a menu). */
	| { kind: "choice" | "pick"; options: PickOption[]; chosen: string }
	| { kind: "text"; text: string; placeholder: string }
	/** A number's field, in `unit` where the setting has one. */
	| { kind: "number"; text: string; placeholder: string; unit: string | undefined };

/** A setting as its row shows it in a scope. */
export interface Row {
	setting: Setting;
	origin: Origin;
	/** In Global: the project holds a value of its own, so Global's doesn't apply there. */
	overridden: boolean;
	control: RowControl;
}

/** The value at a dotted `key` in a settings object, if it is one a setting can hold. */
export function valueAt(settings: Record<string, unknown>, setting: Setting): Value | undefined {
	let at: unknown = settings;
	for (const part of setting.key.split(".")) {
		if (typeof at !== "object" || at === null) return undefined;
		at = (at as Record<string, unknown>)[part];
	}
	const value = setting.normalize?.(at) ?? at;
	return accepts(setting, value) ? value : undefined;
}

/** Whether `value` is of the kind `setting` holds: a file may say anything. */
function accepts(setting: Setting, value: unknown): value is Value {
	switch (setting.control.kind) {
		case "switch":
			return typeof value === "boolean";
		case "number":
			return typeof value === "number" && Number.isFinite(value);
		case "text":
			return typeof value === "string";
		case "choice":
			return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
	}
}

/** `value` as a person reads it. */
export function valueLabel(setting: Setting, value: Value | undefined): string {
	if (value === undefined) return messages.notSet;
	if (setting.control.kind === "choice")
		return setting.control.options.find((option) => option.value === value)?.label ?? String(value);
	if (typeof value === "boolean") return value ? messages.on : messages.off;
	if (typeof value !== "number") return value;
	const unit = setting.control.kind === "number" ? setting.control.unit : undefined;
	return unit === undefined ? messages.number(value) : `${messages.number(value / unit.size)} ${unit.label}`;
}

const idOf = (value: Value | null): string => JSON.stringify(value);

/** A choice of two shows both values; a longer one opens a menu, as a row has no room for three beside its label. */
const IN_SIGHT = 2;

/** Whether `setting` has a row in `scope`: a setting pi reads from the person's file only has none in a project. */
export function listedIn(setting: Setting, scope: Scope): boolean {
	return scope === "global" || setting.globalOnly !== true;
}

/** `setting`'s row in `scope`, over what the files hold. */
export function rowOf(setting: Setting, layers: Layers, scope: Scope): Row {
	const mine = valueAt(layers.global, setting);
	const projects = valueAt(layers.project, setting);
	// What holds without the scope's own value: pi's default under Global, Global's value under a project.
	const inherited = scope === "global" ? setting.fallback : (mine ?? setting.fallback);
	const own = scope === "global" ? mine : projects;
	const shown = own ?? inherited;
	const origin: Origin =
		scope === "project" && projects !== undefined ? "project" : mine !== undefined ? "global" : "default";
	const overridden = scope === "global" && projects !== undefined;
	const same: PickOption = {
		id: idOf(null),
		label: messages.asGlobal(valueLabel(setting, inherited)),
		value: null,
	};
	const { control } = setting;
	switch (control.kind) {
		case "switch": {
			if (scope === "global")
				return { setting, origin, overridden, control: { kind: "switch", checked: shown === true } };
			const options = [
				same,
				...[true, false].map((value) => ({ id: idOf(value), label: valueLabel(setting, value), value })),
			];
			return { setting, origin, overridden, control: { kind: "pick", options, chosen: idOf(own ?? null) } };
		}
		case "choice": {
			const options: PickOption[] = control.options.map(({ value, label }) => ({ id: idOf(value), label, value }));
			// A value the file holds that pi's list doesn't offer (a timeout typed by hand) stays choosable.
			if (shown !== undefined && !options.some((option) => option.value === shown))
				options.push({ id: idOf(shown), label: valueLabel(setting, shown), value: shown });
			if (scope === "project")
				return {
					setting,
					origin,
					overridden,
					control: { kind: "pick", options: [same, ...options], chosen: idOf(own ?? null) },
				};
			const kind = options.length <= IN_SIGHT ? "choice" : "pick";
			return { setting, origin, overridden, control: { kind, options, chosen: idOf(shown ?? null) } };
		}
		case "number": {
			const { unit } = control;
			const size = unit?.size ?? 1;
			return {
				setting,
				origin,
				overridden,
				control: {
					kind: "number",
					text: own === undefined ? "" : String(Number(own) / size),
					// The unit stands beside the number, so the placeholder is the number alone.
					placeholder: inherited === undefined ? messages.notSet : messages.number(Number(inherited) / size),
					unit: unit?.label,
				},
			};
		}
		case "text":
			return {
				setting,
				origin,
				overridden,
				control: {
					kind: "text",
					text: own === undefined ? "" : String(own),
					placeholder: inherited === undefined ? messages.notSet : valueLabel(setting, inherited),
				},
			};
	}
}

/** What a typed text means for `setting`: a value, nothing (the field left empty takes the scope's value away), or why not. */
export function parseTyped(setting: Setting, text: string): { value: Value | null } | { refused: string } {
	const typed = text.trim();
	if (typed === "") return { value: null };
	if (setting.control.kind !== "number") return { value: typed };
	const { min, max, unit } = setting.control;
	const read = Number(typed.replace(/[,_\s]/g, ""));
	// In a unit a fraction may be typed, to the nearest whole number the file holds.
	const number = unit === undefined ? read : Math.round(read * unit.size);
	if (!Number.isSafeInteger(number) || number < min || (max !== undefined && number > max)) {
		if (unit !== undefined)
			return { refused: messages.numberIn(unit.name, min / unit.size, max === undefined ? max : max / unit.size) };
		return { refused: max === undefined ? messages.wholeNumber(min) : messages.wholeNumberBetween(min, max) };
	}
	return { value: number };
}

/** Whether every word of `query` is in `text`, case blind; an empty query finds everything. */
export function matches(text: string, query: string): boolean {
	const lower = text.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.every((word) => lower.includes(word));
}

/** Whether a search for `query` finds `setting`: by its label, description, group, key or values. */
export function found(setting: Setting, query: string): boolean {
	const options = setting.control.kind === "choice" ? setting.control.options.map((option) => option.label) : [];
	return matches([setting.label, setting.description ?? "", setting.group, setting.key, ...options].join("\n"), query);
}

/** Rows that stand together under a heading. */
export interface RowGroup {
	heading: string;
	rows: Row[];
}

/** The rows of `settings` a search for `query` finds in `scope`, by group in the order listed; a group without rows is left out. */
export function rowGroups(settings: readonly Setting[], layers: Layers, scope: Scope, query: string): RowGroup[] {
	const groups = new Map<string, Row[]>();
	for (const setting of settings) {
		if (!listedIn(setting, scope) || !found(setting, query)) continue;
		const rows = groups.get(setting.group) ?? [];
		groups.set(setting.group, rows);
		rows.push(rowOf(setting, layers, scope));
	}
	return [...groups].map(([heading, rows]) => ({ heading, rows }));
}
