// The text pi's `/copy` copies: the last answer of the branch showing, as `AgentSession.getLastAssistantText` picks
// it. Read from the page's own entries, so the copy happens within the press that asked for it (a browser lets a
// page write the clipboard only then).

import type { SessionEntry } from "../../protocol/session.ts";

/** The text of the last answer in `branch`; none while the agent has not answered in words. */
export function lastAnswerText(branch: readonly SessionEntry[]): string | undefined {
	for (let at = branch.length - 1; at >= 0; at--) {
		const entry = branch[at];
		if (entry?.type !== "message" || entry.message.role !== "assistant") continue;
		const text = entry.message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
		// A turn that was stopped, failed or only called tools is passed over unless it said something.
		if (entry.message.stopReason !== "stop" && text.trim() === "") continue;
		return text.trim() || undefined;
	}
	return undefined;
}
