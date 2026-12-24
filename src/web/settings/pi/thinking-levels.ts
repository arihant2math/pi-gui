// The rows of "Default thinking level per model": pi's `modelThinkingLevels`, a level per `provider/id`. One row per
// model a provider offers now, and one per model that has a level saved and is offered no more, so it can be taken
// away. As pure functions over the models and what the settings files hold.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ModelInfo } from "../../../protocol/methods.ts";
import { messages } from "./messages.ts";
import { type Layers, matches, type PickOption, type Scope } from "./model.ts";

/** The setting's key: a map whose own keys hold dots and slashes, so it is written whole. */
export const MODEL_LEVELS = "modelThinkingLevels";

/** A model's row: its level in the scope, and the levels it can take. */
export interface LevelRow {
	/** `provider/id`, the map's key. */
	key: string;
	label: string;
	/** No provider offers it now. */
	gone: boolean;
	/** The first takes the scope's level away; `value` is a level otherwise. */
	options: PickOption[];
	chosen: string;
}

/** The levels a settings file saves, by `provider/id`. */
export function savedLevels(settings: Record<string, unknown>): Record<string, string> {
	const saved = settings[MODEL_LEVELS];
	if (typeof saved !== "object" || saved === null) return {};
	return Object.fromEntries(
		Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
	);
}

/** The map `own` with `key` at `level`, or without it (`null`); `null` when nothing is left to save. */
export function withLevel(
	own: Record<string, string>,
	key: string,
	level: string | null,
): Record<string, string> | null {
	const { [key]: _, ...rest } = own;
	const next = level === null ? rest : { ...rest, [key]: level };
	return Object.keys(next).length === 0 ? null : next;
}

/** The level a session in the folder starts at on the model `key`: the project's for it, else Global's, else the default. */
export function levelInForce({ global, project }: Layers, key: string): string {
	const fallback = [project.defaultThinkingLevel, global.defaultThinkingLevel].find(
		(each): each is string => typeof each === "string",
	);
	return savedLevels(project)[key] ?? savedLevels(global)[key] ?? fallback ?? "medium";
}

const NONE = "";

/** Every model's row in `scope`: the models offered now in the order given, then saved ones that are gone. */
export function levelRows(models: readonly ModelInfo[], layers: Layers, scope: Scope): LevelRow[] {
	const own = savedLevels(scope === "global" ? layers.global : layers.project);
	const inherited = scope === "global" ? {} : savedLevels(layers.global);
	const row = (key: string, label: string, levels: readonly ThinkingLevel[], gone: boolean): LevelRow => {
		const fallback = inherited[key] ?? messages.defaultLevel;
		const none = scope === "global" ? messages.defaultLevel : messages.asGlobal(fallback);
		const saved = own[key];
		// A saved level the model no longer takes stays choosable until it is changed.
		const offered = saved === undefined || levels.includes(saved as ThinkingLevel) ? levels : [...levels, saved];
		return {
			key,
			label,
			gone,
			options: [
				{ id: NONE, label: none, value: null },
				...offered.map((level) => ({ id: level, label: level, value: level })),
			],
			chosen: saved ?? NONE,
		};
	};
	const offered = models.filter((model) => model.available);
	const known = new Set(offered.map((model) => `${model.provider}/${model.id}`));
	return [
		...offered.map((model) =>
			row(
				`${model.provider}/${model.id}`,
				messages.modelOf(model.name, model.provider),
				model.thinkingLevels,
				false,
			),
		),
		...Object.keys(own)
			.filter((key) => !known.has(key))
			.map((key) => row(key, key, [], true)),
	];
}

/** How many models have a level saved in `scope`. */
export function savedCount(layers: Layers, scope: Scope): number {
	return Object.keys(savedLevels(scope === "global" ? layers.global : layers.project)).length;
}

/** What a search finds of the levels: the row that folds them, else the rows of the models it names. */
export function levelsFound(rows: readonly LevelRow[], query: string): { fold: boolean; named: LevelRow[] } {
	const fold = matches(`${messages.modelThinking}\n${messages.groups.thinking}`, query);
	return { fold, named: fold ? [] : rows.filter((row) => matches(`${row.label}\n${row.key}`, query)) };
}

/** How many models a fold lists whole. */
const FEW = 24;

/**
 * The rows the fold shows open: every model while they are few; past that only those with a level saved, the rest
 * being found by the section's search (`cut`).
 */
export function foldedRows(rows: readonly LevelRow[]): { rows: readonly LevelRow[]; cut: boolean } {
	if (rows.length <= FEW) return { rows, cut: false };
	return { rows: rows.filter((row) => row.chosen !== ""), cut: true };
}
