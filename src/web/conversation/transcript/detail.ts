// How much of a turn the transcript shows: a preference of this browser. Until the person picks one, pi's
// `hideThinkingBlock` setting says it: "With thinking" where the person set it to show thinking, else "Standard".

import { stored, useStored } from "../../kit/stored.ts";
import { useSettings } from "../../stores/settings.ts";
import type { Detail } from "../model/rows.ts";

/** Every level, least first. */
export const DETAIL_LEVELS: readonly Detail[] = [1, 2, 3, 4];

/** The person's own level; `undefined` until they pick one. */
export const detailPreference = stored<Detail | undefined>("pi-gui.transcript.detail", undefined, (raw) =>
	raw === 1 || raw === 2 || raw === 3 || raw === 4 ? raw : undefined,
);

/** The detail level the transcript shows at. */
export function useDetail(): Detail {
	const [picked] = useStored(detailPreference);
	// Without the setting the transcript shows at "Standard".
	const showsThinking = useSettings().settings?.merged.hideThinkingBlock === false;
	return picked ?? (showsThinking ? 3 : 2);
}
