// What the rail and the title show of a conversation, and what the composer's history starts with.

import { branchOf } from "./branch.ts";
import { skillOf, textOf } from "./content.ts";
import type { ConversationState } from "./state.ts";

/** How a conversation stands, as the rail marks it. */
export type ConversationStatus = "idle" | "working" | "waiting" | "failed";

/** The texts the person sent on the current branch, oldest first. */
export function sentTexts(state: ConversationState): readonly string[] {
	const texts: string[] = [];
	for (const entry of branchOf(state.entries, state.leafId)) {
		if (entry.type !== "message" || entry.message.role !== "user") continue;
		const text = textOf(entry.message.content);
		const said = skillOf(text)?.text ?? text;
		if (said.trim() !== "") texts.push(said);
	}
	return texts;
}

/**
 * A conversation's title and status. The title is an extension's, else the session's name, else the first line the
 * person wrote; empty before any of them.
 */
export function conversationSummary(state: ConversationState): { title: string; status: ConversationStatus } {
	const { activity, name, ui } = state.session;
	const title = ui.title ?? name ?? sentTexts(state)[0]?.trim().split("\n", 1)[0] ?? "";
	if (state.requests.length > 0) return { title, status: "waiting" };
	const working =
		activity.running ||
		activity.compacting !== undefined ||
		activity.summarizingBranch ||
		activity.retry !== undefined ||
		activity.bash !== undefined;
	if (working) return { title, status: "working" };
	const branch = branchOf(state.entries, state.leafId);
	const at = branch.findLastIndex((entry) => entry.type === "message");
	const last = branch[at];
	const { failure } = state;
	const failed =
		// A compaction's failure counts until the conversation went on after it.
		(failure !== undefined && branch.findIndex((entry) => entry.id === failure.after) >= at) ||
		(last?.type === "message" && last.message.role === "assistant" && last.message.stopReason === "error");
	return { title, status: failed ? "failed" : "idle" };
}
