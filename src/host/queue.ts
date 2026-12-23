// Taking one message out of pi's queue.
//
// pi gives back only the whole queue (`clearQueue`). Sending the others again would put them through extensions' input
// handlers a second time, and a run could end before they are back. So one message is taken out of pi's own lists in a
// single step, past pi's public API. A queued message is in two places there: its text in the session's list, which is
// what a page sees, and the message itself, pictures included, in the agent's queue.

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AgentSession } from "@earendil-works/pi-coding-agent";

/** One of pi's two queues. */
export type QueueKind = "steering" | "followUp";

/** Where pi 1.10.0 keeps queued messages; private there. */
interface Queues {
	_steeringMessages: string[];
	_followUpMessages: string[];
	_emitQueueUpdate(): void;
	agent: Record<`${QueueKind}Queue`, { messages: AgentMessage[] }>;
}

/** Whether `message` is one the person queued with this text: pi puts the text first, the pictures after it. */
function says(message: AgentMessage, text: string): boolean {
	if (message.role !== "user" || typeof message.content === "string") return false;
	const first = message.content[0];
	return first?.type === "text" && first.text === text;
}

/** Take the message at `index` out of a queue of `session`, and tell the session's listeners. */
export function removeQueued(session: AgentSession, kind: QueueKind, index: number): void {
	const queues = session as unknown as Queues;
	const texts = queues[`_${kind}Messages`];
	const messages = queues.agent[`${kind}Queue`].messages;
	const text = texts[index];
	// The agent's queue also holds what extensions queued, and no longer what is being delivered, so the message is
	// found by its text, counted from the end where both lists grow.
	const later = texts.slice(index + 1).filter((each) => each === text).length;
	const at = messages.flatMap((message, at) => (says(message, text) ? [at] : [])).at(-1 - later);
	if (at === undefined) throw new Error("That message is no longer queued.");
	texts.splice(index, 1);
	messages.splice(at, 1);
	queues._emitQueueUpdate();
}
