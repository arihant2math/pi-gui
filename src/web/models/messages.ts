// The words of models and thinking levels: the command menu's pages, the Models section, and the notices about them.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";

const LEVELS: Record<ThinkingLevel, string> = {
	off: "Off",
	minimal: "Minimal",
	low: "Low",
	medium: "Medium",
	high: "High",
	xhigh: "Extra high",
	max: "Max",
};

/** What each level means, as pi's `/thinking` says it. */
const LEVEL_HINTS: Record<ThinkingLevel, string> = {
	off: "No reasoning",
	minimal: "Very brief reasoning",
	low: "Light reasoning",
	medium: "Moderate reasoning",
	high: "Deep reasoning",
	xhigh: "Extra-high reasoning",
	max: "Maximum reasoning",
};

/** Every string of this area, by key. */
export const messages = {
	level: (level: ThinkingLevel) => LEVELS[level],
	levelHint: (level: ThinkingLevel) => LEVEL_HINTS[level],
	isDefault: "Default",
	current: "In use",

	changeModel: "Change model…",
	changeLevel: "Change thinking level…",
	setDefaultModel: "Set default model…",
	setDefaultLevel: "Set default thinking level…",
	modelChip: "Model",
	defaultModelChip: "Default model",
	levelChip: "Thinking level",
	defaultLevelChip: "Default thinking level",
	searchModels: "Search models",
	searchLevels: "Search levels",
	alsoDefault: "to make it the default too",
	inCycle: "In the cycle",
	loading: "Loading…",
	couldntLoad: "Couldn't load the models.",
	noModels: "No provider is signed in.",
	signIn: "Sign in…",
	nothingFound: "Nothing found",
	noLevels: "This model doesn't think.",
	defaultModelSet: (name: string) => `Default model: ${name}`,
	defaultLevelSet: (level: ThinkingLevel) => `Default thinking level: ${LEVELS[level]}`,
};
