// How much of a turn the transcript shows: a preference of this browser. Until the person picks one, pi's
// `hideThinkingBlock` setting says it: "With thinking" where the person set it to show thinking, else "Standard".

import { useEffect, useState } from "react";
import { stored, useStored } from "../../kit/stored.ts";
import { useServer } from "../../transport/server.ts";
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
	const server = useServer();
	const [showsThinking, setShowsThinking] = useState(false);
	const unpicked = picked === undefined;
	useEffect(() => {
		if (!unpicked) return;
		let current = true;
		const read = () =>
			server.call("global.settings", {}).then(
				({ merged }) => {
					if (current) setShowsThinking(merged.hideThinkingBlock === false);
				},
				// Without the setting the transcript shows at "Standard".
				() => {},
			);
		void read();
		const stop = server.on("global.changed", ({ what }) => {
			if (what === "settings") void read();
		});
		return () => {
			current = false;
			stop();
		};
	}, [server, unpicked]);
	return picked ?? (showsThinking ? 3 : 2);
}
