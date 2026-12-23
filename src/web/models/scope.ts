// The models model cycling goes through, edited as pi's `/scoped-models` edits them (after pi's
// scoped-models-selector.ts): `undefined` is every model, which pi stores as no list; a list is the cycle in its
// order. An entry is a model by `provider/id`, or a pattern from `settings.json` that names no usable model, kept
// until it is taken out. Pure functions; `all` is every usable model's key.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ModelDefaults } from "../../protocol/methods.ts";

/** One entry of the cycle: `provider/id`, and the thinking level its entry pins. */
export interface ScopeEntry {
	key: string;
	thinkingLevel: ThinkingLevel | undefined;
}

/** The cycle: a list in its order, or `undefined` for every model. */
export type Scope = readonly ScopeEntry[] | undefined;

/** A model's key: `provider/id`, as `enabledModels` names it. */
export function keyOf(model: { provider: string; id: string }): string {
	return `${model.provider}/${model.id}`;
}

/** The cycle pi's settings hold: the models its entries name, then the entries that name none. */
export function scopeOf(defaults: Pick<ModelDefaults, "enabled" | "unmatched">): Scope {
	if (defaults.enabled === undefined) return undefined;
	return [
		...defaults.enabled.map((model) => ({ key: keyOf(model), thinkingLevel: model.thinkingLevel })),
		...defaults.unmatched.map((key) => ({ key, thinkingLevel: undefined })),
	];
}

/** Whether the model `key` is in the cycle. */
export function inScope(scope: Scope, key: string): boolean {
	return scope === undefined || scope.some((entry) => entry.key === key);
}

/** A list that holds every usable model and nothing else is every model: no list. One that pins a level says more. */
function collapsed(list: readonly ScopeEntry[], all: readonly string[]): Scope {
	const usable = new Set(all);
	const plainly = list.every((entry) => usable.has(entry.key) && entry.thinkingLevel === undefined);
	return list.length === all.length && plainly ? undefined : list;
}

const plain = (key: string): ScopeEntry => ({ key, thinkingLevel: undefined });

/** The cycle with `key` switched: out if it is in, at the end if it is not. */
export function toggled(scope: Scope, all: readonly string[], key: string): Scope {
	if (scope === undefined) return all.filter((each) => each !== key).map(plain);
	const has = scope.some((entry) => entry.key === key);
	return collapsed(has ? scope.filter((entry) => entry.key !== key) : [...scope, plain(key)], all);
}

/** The cycle with every model of `keys` in it (all of them when left out), the new ones at the end. */
export function withAll(scope: Scope, all: readonly string[], keys: readonly string[] = all): Scope {
	if (scope === undefined) return undefined;
	const has = new Set(scope.map((entry) => entry.key));
	return collapsed([...scope, ...keys.filter((key) => !has.has(key)).map(plain)], all);
}

/** The cycle without the models of `keys`; without any entry when left out. */
export function without(scope: Scope, all: readonly string[], keys?: readonly string[]): Scope {
	if (keys === undefined) return [];
	const out = new Set(keys);
	return (scope ?? all.map(plain)).filter((entry) => !out.has(entry.key));
}

/** The cycle with `key` one place earlier (`-1`) or later (`1`); unchanged at an end, and while it is every model. */
export function moved(scope: Scope, key: string, by: -1 | 1): Scope {
	if (scope === undefined) return undefined;
	const from = scope.findIndex((entry) => entry.key === key);
	const to = from + by;
	if (from === -1 || to < 0 || to >= scope.length) return scope;
	const list = [...scope];
	[list[from], list[to]] = [list[to] as ScopeEntry, list[from] as ScopeEntry];
	return list;
}

/** What `enabledModels` holds for the cycle: its entries as pi writes them, or `null` for no list. */
export function patternsOf(scope: Scope): string[] | null {
	if (scope === undefined) return null;
	return scope.map(({ key, thinkingLevel }) => (thinkingLevel === undefined ? key : `${key}:${thinkingLevel}`));
}

/**
 * The models a session cycles through for the cycle, as pi applies an edit to the session it was made in: the usable
 * ones of a list, or none (which is every model) when the list holds none of them or all of them.
 */
export function sessionScope(scope: Scope, all: readonly string[]): readonly ScopeEntry[] {
	if (scope === undefined) return [];
	const usable = new Set(all);
	return (
		collapsed(
			scope.filter((entry) => usable.has(entry.key)),
			all,
		) ?? []
	);
}
