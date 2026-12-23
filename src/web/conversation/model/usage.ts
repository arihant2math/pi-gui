// What used a model in a session, entry by entry: the answers, and what pi's totals count besides them (a tool that
// asked a model itself, a cache warm, the summary of a compaction or of a branch). Pure.

import type { Usage } from "@earendil-works/pi-ai";
import type { SessionEntry } from "../../../protocol/session.ts";

/** The model an entry's usage is billed to and that usage; none for an entry that used no model. */
export function usageOf(entry: SessionEntry): { model: string | undefined; usage: Usage } | undefined {
	switch (entry.type) {
		case "message": {
			const { message } = entry;
			if (message.role === "assistant") {
				// A router answers under the name of the model it chose.
				return { model: `${message.provider}/${message.responseModel ?? message.model}`, usage: message.usage };
			}
			return message.role === "toolResult" && message.usage ? { model: undefined, usage: message.usage } : undefined;
		}
		case "usage":
			return { model: `${entry.provider}/${entry.model}`, usage: entry.usage };
		case "branch_summary":
		case "compaction":
			return entry.usage ? { model: undefined, usage: entry.usage } : undefined;
		default:
			return undefined;
	}
}

/** How many times the session was compacted, on every branch, as pi counts them. */
export function compactions(entries: readonly SessionEntry[]): number {
	return entries.filter((entry) => entry.type === "compaction").length;
}
