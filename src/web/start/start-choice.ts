// What a new session starts on, as the start screen's pickers show and change it: pi's own choice (the model
// `global.modelDefaults` names, at the level pi starts that model at) until the person picks another. A pick is kept
// here, in the page, until the session is made with it.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { useMemo, useState } from "react";
import type { ModelDefaults, ModelInfo } from "../../protocol/methods.ts";
import { useModels } from "../conversation/composer/footer/models.ts";
import type { StartChoice } from "../conversation/index.ts";
import { useModelDefaults } from "../models/defaults.ts";

/** A model by its provider and id. */
type Named = Pick<ModelInfo, "provider" | "id">;

/** What the person picked, as `sessions.create` takes it; a field left out is pi's own choice. */
export interface Picked {
	model?: Named;
	thinkingLevel?: ThinkingLevel;
}

/** pi's thinking levels, lowest first. */
const LEVELS: readonly ThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

/** The level of `offered` that pi runs a model at when `wanted` is asked for: itself, else the next higher, else the next lower. */
export function nearestLevel(offered: readonly ThinkingLevel[], wanted: ThinkingLevel): ThinkingLevel {
	const at = LEVELS.indexOf(wanted);
	const has = (level: ThinkingLevel) => offered.includes(level);
	return LEVELS.slice(at).find(has) ?? LEVELS.slice(0, at).findLast(has) ?? "off";
}

/**
 * The level pi starts `model` at: the one its entry in the cycle pins, else the one saved for the model, else the
 * saved default, else medium; the nearest of them the model has.
 */
export function startLevel(model: ModelInfo, defaults: ModelDefaults | undefined): ThinkingLevel {
	const pinned = defaults?.enabled?.find((each) => each.provider === model.provider && each.id === model.id);
	const saved = defaults?.thinkingLevels[`${model.provider}/${model.id}`];
	return nearestLevel(model.thinkingLevels, pinned?.thinkingLevel ?? saved ?? defaults?.thinkingLevel ?? "medium");
}

/** The start screen's choice for its pickers (none while the models are read), and what was picked, for the session. */
export function useStartChoice(): { choice: StartChoice | undefined; picked: Picked } {
	const offered = useModels();
	const read = useModelDefaults();
	const [picked, setPicked] = useState<Picked>({});
	const choice = useMemo<StartChoice | undefined>(() => {
		if (offered.kind === "loading" || read.kind === "loading") return undefined;
		const models = offered.kind === "ready" ? offered.models : [];
		const defaults = read.kind === "ready" ? read.defaults : undefined;
		const find = (named: Named | undefined) =>
			named && models.find((each) => each.provider === named.provider && each.id === named.id);
		const model = find(picked.model ?? defaults?.start);
		const levels = model?.thinkingLevels ?? [];
		return {
			model,
			scoped: defaults?.enabled?.flatMap((each) => find(each) ?? []) ?? [],
			level:
				model === undefined
					? "off"
					: picked.thinkingLevel === undefined
						? startLevel(model, defaults)
						: nearestLevel(levels, picked.thinkingLevel),
			levels,
			pickModel: ({ provider, id }) => setPicked((before) => ({ ...before, model: { provider, id } })),
			pickLevel: (thinkingLevel) => setPicked((before) => ({ ...before, thinkingLevel })),
		};
	}, [offered, read, picked]);
	return { choice, picked };
}
