// Which of pi's notices a transcript shows: the person's `notices.*` settings, the price of a cache read where the
// cache-miss notice needs it, and where pi's extra-usage warning stands. pi says that warning once per process; the
// page says it once per load, after the last message there was when it came due.

import { type RefObject, useEffect, useMemo, useState } from "react";
import { usePiSetting, usePiSettings } from "../../settings/pi/pi-setting.ts";
import { useModels } from "../composer/footer/models.ts";
import type { NoticeChoice } from "../model/notices.ts";
import type { Row } from "../model/rows.ts";
import type { ConversationState } from "../model/state.ts";

/** Where this page said the extra-usage warning. */
let said: { readonly session: string; readonly after: string } | undefined;

/** The notices `state`'s transcript shows; `drawn` holds its rows as last drawn. */
export function useNoticeChoice(state: ConversationState, drawn: RefObject<readonly Row[]>): NoticeChoice {
	const cacheMisses = usePiSetting("notices.cacheMisses") === true;
	const cacheWarming = usePiSetting("notices.cacheWarming") === true;
	const compactionCosts = usePiSetting("notices.compactionCosts") === true;
	const reasoningDrops = usePiSetting("notices.reasoningDrops") === true;
	const models = useModels(cacheMisses);
	const cacheReadPrice = useMemo(() => {
		const prices = new Map<string, number>();
		if (models.kind === "ready") {
			for (const { provider, id, cost } of models.models) prices.set(`${provider}/${id}`, cost.cacheRead);
		}
		return (provider: string, model: string) => prices.get(`${provider}/${model}`);
	}, [models]);

	const { sessionId } = state;
	// On by default: not before the person's settings are read, where they may have switched it off.
	const settingsRead = usePiSettings() !== undefined;
	const warns = usePiSetting("warnings.anthropicExtraUsage") === true && settingsRead;
	const due = warns && state.session.extraUsage === true;
	const [saidAfter, setSaidAfter] = useState(() => (said?.session === sessionId ? said.after : undefined));
	useEffect(() => {
		if (!due || said !== undefined) return;
		const after = drawn.current.findLast(({ kind }) => kind === "edge" || kind === "user" || kind === "answer")?.key;
		if (after === undefined) return;
		said = { session: sessionId, after };
		setSaidAfter(after);
	}, [due, drawn, sessionId]);

	// Said once, it stays where it is for as long as the setting does.
	const extraUsageAfter = warns ? saidAfter : undefined;
	return useMemo(
		() => ({ cacheMisses, cacheWarming, compactionCosts, reasoningDrops, cacheReadPrice, extraUsageAfter }),
		[cacheMisses, cacheWarming, compactionCosts, reasoningDrops, cacheReadPrice, extraUsageAfter],
	);
}
