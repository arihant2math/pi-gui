// Taking one message out of pi's queue.
//
// pi gives back only the whole queue (`clearQueue`). Sending the others again would put them through extensions' input
// handlers a second time, and a run could end before they are back. So one message is taken out of pi's own lists in a
// single step, past pi's public API (pi-internal.ts).

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { queuedIn } from "./pi-internal.ts";

/** One of pi's two queues. */
export type QueueKind = "steering" | "followUp";

/** Whether `message` is one the person queued with this text: pi puts the text first, the pictures after it. */
function says(message: AgentMessage, text: string): boolean {
	if (message.role !== "user" || typeof message.content === "string") return false;
	const first = message.content[0];
	return first?.type === "text" && first.text === text;
}

/** Take the message at `index` out of a queue of `session`. pi tells nobody: the caller says how the queue stands now. */
export function removeQueued(session: AgentSession, kind: QueueKind, index: number): void {
	const { texts, messages } = queuedIn(session, kind);
	const text = texts[index];
	// The agent's queue also holds what extensions queued, and no longer what is being delivered, so the message is
	// found by its text, counted from the end where both lists grow.
	const later = texts.slice(index + 1).filter((each) => each === text).length;
	const at = messages.flatMap((message, at) => (says(message, text) ? [at] : [])).at(-1 - later);
	if (at === undefined) throw new Error("That message is no longer queued.");
	texts.splice(index, 1);
	messages.splice(at, 1);
}
