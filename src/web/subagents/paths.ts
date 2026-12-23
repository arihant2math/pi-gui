// Where a subagent's conversation is: a path of ids from the session down. A subagent the session's agent started
// has its id as its path; one started by another subagent has `<that one's path>/<its id>`. The Subagent pane's target
// is a path, and its conversation, `agent:<path>`, is what stops it (`session.abort`).

import type { ConversationId } from "../../protocol/session.ts";

/** What comes before a path in a subagent's conversation id. */
const PREFIX = "agent:";

/** The path of subagent `id` started in conversation `owner`. */
export function agentPath(owner: ConversationId, id: string): string {
	return owner.startsWith(PREFIX) ? `${owner.slice(PREFIX.length)}/${id}` : id;
}

/** The conversation of the subagent at `path`. */
export function conversationOf(path: string): ConversationId {
	return `${PREFIX}${path}`;
}

/** The conversation that started the subagent at `path` and lists it, and its id there. */
export function ownerOf(path: string): { conversation: ConversationId; id: string } {
	const slash = path.lastIndexOf("/");
	if (slash === -1) return { conversation: "main", id: path };
	return { conversation: conversationOf(path.slice(0, slash)), id: path.slice(slash + 1) };
}
