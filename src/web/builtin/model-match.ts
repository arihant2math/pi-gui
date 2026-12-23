// What `/model` and `/thinking` take as their argument, as pi reads them: a model by its exact name, the next
// thinking level in a model's row of them.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";

/** A model by its two names. */
export interface ModelName {
	provider: string;
	id: string;
}

/**
 * The model `typed` names exactly, case blind: `provider/id`, or an id alone that only one of `models` has. None for
 * anything looser: pi's `/model` then opens its list instead of guessing.
 */
export function exactModel<M extends ModelName>(typed: string, models: readonly M[]): M | undefined {
	const wanted = typed.trim().toLowerCase();
	const whole = models.find((model) => `${model.provider}/${model.id}`.toLowerCase() === wanted);
	if (whole !== undefined) return whole;
	const byId = models.filter((model) => model.id.toLowerCase() === wanted);
	return byId.length === 1 ? byId[0] : undefined;
}

/** The level after `level` in `levels`, the first after the last; none where there is nothing to cycle through. */
export function nextLevel(level: ThinkingLevel, levels: readonly ThinkingLevel[]): ThinkingLevel | undefined {
	if (levels.length < 2) return undefined;
	return levels[(levels.indexOf(level) + 1) % levels.length];
}
