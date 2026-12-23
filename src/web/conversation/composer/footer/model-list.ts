// From Pi Roam's plugins/providers/model-list.ts, over pi's model list: the scoped models stand first under no
// heading, and a model carries its provider's words itself, as the scoped group mixes providers.
//
// The model picker's list: the models grouped by provider, or ranked by how well each matches while searching. The
// picker scores each field separately, folded once per change of the models.

import type { ModelInfo } from "../../../../protocol/methods.ts";
import type { ModelRef } from "../../../../protocol/session.ts";
import { folded, type SearchWord, scoreOf } from "./search.ts";

/**
 * A model the picker lists: its provider's name as people know it (`providerLabel`), the model, its folded name and
 * id, its provider's folded name and id, and `key`, the provider and the model's id (its React key: two providers may
 * offer one model id). One object for as long as the model and its provider's name stay (`listedModels`' `before`),
 * so a memoized row renders only for its own change.
 */
export type ListedModel = {
	readonly key: string;
	readonly providerLabel: string;
	readonly info: ModelInfo;
	readonly nameText: string;
	readonly idText: string;
	readonly accountText: string;
	readonly providerText: string;
};

/** One group of the list: a provider's models by name under its name, or the scoped models under no heading. */
export type ModelGroup = {
	/** The provider's id; `undefined` for the scoped models. */
	readonly provider: string | undefined;
	readonly providerLabel: string;
	readonly models: readonly ListedModel[];
};

/** A provider id holds no line break: the key names one provider's one model. */
export function modelKey(model: Pick<ModelRef, "provider" | "id">): string {
	return `${model.provider}\n${model.id}`;
}

/**
 * The available ones of `models` as the picker lists them, by provider in the order given: each model's and
 * provider's words folded once per change of the models, never per keystroke. A model listed in `before` (the listing
 * before) with the same provider name and the same object keeps its object there.
 */
export function listedModels(
	models: readonly ModelInfo[],
	providerNames: ReadonlyMap<string, string>,
	before: readonly ModelGroup[] = NO_GROUPS,
): readonly ModelGroup[] {
	const kept = new Map<string, ListedModel>();
	for (const group of before) for (const listed of group.models) kept.set(listed.key, listed);
	const byProvider = new Map<string, ListedModel[]>();
	for (const info of models) {
		if (!info.available) continue;
		const providerLabel = providerNames.get(info.provider) ?? info.provider;
		const key = modelKey(info);
		const last = kept.get(key);
		const listed =
			last !== undefined && last.providerLabel === providerLabel && last.info === info
				? last
				: {
						key,
						providerLabel,
						info,
						nameText: folded(info.name),
						idText: folded(info.id),
						accountText: folded(providerLabel),
						providerText: folded(info.provider),
					};
		const group = byProvider.get(info.provider);
		if (group === undefined) byProvider.set(info.provider, [listed]);
		else group.push(listed);
	}
	return [...byProvider].map(([provider, group]) => ({
		provider,
		providerLabel: group[0]!.providerLabel,
		models: group.sort(byName),
	}));
}

/** No listing before: every model listed anew. */
const NO_GROUPS: readonly ModelGroup[] = [];

/** By name, the model's id breaking ties. */
function byName(a: ListedModel, b: ListedModel): number {
	return a.info.name.localeCompare(b.info.name) || a.info.id.localeCompare(b.info.id);
}

/**
 * The groups before anything is typed, in the list's order: the scoped models first under no heading (in the scope's
 * order), then the rest by provider, the provider in use first.
 */
export function groupedModels(
	listed: readonly ModelGroup[],
	scoped: readonly Pick<ModelRef, "provider" | "id">[],
	current: string | undefined,
): readonly ModelGroup[] {
	const byKey = new Map(listed.flatMap((group) => group.models.map((model) => [model.key, model] as const)));
	const inScope = scoped.flatMap((model) => byKey.get(modelKey(model)) ?? []);
	const scopedKeys = new Set(inScope.map((model) => model.key));
	const rest = listed
		.map((group) => ({ ...group, models: group.models.filter((model) => !scopedKeys.has(model.key)) }))
		.filter((group) => group.models.length > 0)
		// A stable sort: the others keep the order given.
		.sort((a, b) => Number(b.provider === current) - Number(a.provider === current));
	return inScope.length === 0 ? rest : [{ provider: undefined, providerLabel: "", models: inScope }, ...rest];
}

/**
 * The picker's ranked results, or undefined for the grouped list. Each term must match in one field: a match
 * starting in a provider and finishing in a model could find "opus" in "OpenRouter" and "Claude Sonnet".
 * Spaces and slashes separate terms, not dots: the two digits in "5.5" cannot both match the 5 in "4.5".
 */
export function rankedModels(groups: readonly ModelGroup[], query: string): readonly ListedModel[] | undefined {
	const words = query
		.split(/[\s/]+/)
		.map(folded)
		.filter(Boolean);
	if (words.length === 0) return undefined;
	const phrase = words.join(" ");
	const terms = words.map(searchTerm);
	// A provider's scores, once per provider: its models share them.
	const providers = new Map<string, readonly number[]>();
	const providerScores = (model: ListedModel): readonly number[] => {
		let scores = providers.get(model.info.provider);
		if (scores === undefined) {
			scores = terms.map(({ word }) => {
				const account = scoreOf(word, model.accountText);
				return model.accountText === model.providerText
					? account
					: Math.min(account, scoreOf(word, model.providerText));
			});
			providers.set(model.info.provider, scores);
		}
		return scores;
	};
	const found: { model: ListedModel; rank: number; score: number }[] = [];
	for (const group of groups) {
		for (const model of group.models) {
			const provider = providerScores(model);
			let score = 0;
			for (let i = 0; i < terms.length; i++) {
				const { word, swapped } = terms[i]!;
				let best = Math.min(provider[i]!, scoreOf(word, model.nameText), scoreOf(word, model.idText));
				if (best === Infinity && swapped !== undefined)
					best = 5 + Math.min(scoreOf(swapped, model.nameText), scoreOf(swapped, model.idText));
				score += best;
				if (score === Infinity) break;
			}
			if (score === Infinity) continue;
			// A named provider competes with a proxy whose displayed model name starts with that provider.
			const named = words.includes(model.accountText) || words.includes(model.providerText);
			const rank = model.nameText.startsWith(phrase) || named ? 0 : 1;
			found.push({ model, rank, score });
		}
	}
	// The stable sort keeps group order, then model name, for ties.
	found.sort((a, b) => a.rank - b.rank || a.score - b.score);
	return found.map(({ model }) => model);
}

/** The version may come first in the model id: "codex52" for "gpt-5.2-codex", or the reverse. */
function searchTerm(text: string): { word: SearchWord; swapped?: SearchWord } {
	const forward = /^([a-z]+)([0-9]+)$/.exec(text);
	const parts = forward ?? /^([0-9]+)([a-z]+)$/.exec(text);
	if (!parts) return { word: { text } };
	const swapped = parts[2]! + parts[1]!;
	return forward
		? { word: { text, stem: parts[1]! }, swapped: { text: swapped } }
		: { word: { text }, swapped: { text: swapped, stem: parts[2]! } };
}
