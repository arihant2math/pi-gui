// Opens the Steps pane on a run. A session has one Steps pane (its view is `single`): opening another run takes the
// place of the one open, where the layout would otherwise add a tab per run.

import { useCallback } from "react";
import type { ConversationId } from "../../../protocol/session.ts";
import { usePanes } from "../../panes/panes.ts";
import { stepsTarget } from "./shown.ts";

/** Shows run `id` (its first step's id) of a conversation in the session's Steps pane. */
export function useOpenSteps(conversation: ConversationId): (id: string) => void {
	const panes = usePanes();
	return useCallback((id: string) => panes.open("steps", stepsTarget(conversation, id)), [panes, conversation]);
}
