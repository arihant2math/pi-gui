// Opens the Steps pane on a run. A session has one Steps pane: opening another run takes the place of the one shown,
// where the layout would otherwise add a tab per run.

import { useCallback } from "react";
import type { ConversationId } from "../../../protocol/session.ts";
import { usePanes } from "../../panes/panes.ts";
import { shownStepsTarget, stepsTarget } from "./shown.ts";

/** Shows run `id` (its first step's id) of a conversation in the session's Steps pane. */
export function useOpenSteps(session: string, conversation: ConversationId): (id: string) => void {
	const panes = usePanes();
	return useCallback(
		(id: string) => {
			const target = stepsTarget(conversation, id);
			const shown = shownStepsTarget(session);
			if (shown !== undefined && shown !== target) panes.close("steps", shown);
			panes.open("steps", target);
		},
		[panes, session, conversation],
	);
}
