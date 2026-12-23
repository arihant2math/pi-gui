// A conversation's events in wire form.

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { SessionState, WireAgentEvent } from "../protocol/session.ts";
import type { EventBody } from "./feature.ts";

type Update = Extract<AgentSessionEvent, { type: "message_update" }>;

/**
 * A `message_update` without the message so far, which grows with every delta; a tool call's start keeps the call's
 * id and name, which only that message held. This is what pi's JSON mode sends.
 */
function toWireUpdate(event: Update): WireAgentEvent {
	const usage = (event.message as AssistantMessage).usage;
	const delta = event.assistantMessageEvent;
	if (!("partial" in delta)) return { type: "message_update", usage, assistantMessageEvent: delta };
	const { partial, ...rest } = delta;
	if (rest.type !== "toolcall_start") return { type: "message_update", usage, assistantMessageEvent: rest };
	const call = partial.content[rest.contentIndex];
	const named = call?.type === "toolCall" ? { id: call.id, toolName: call.name } : { id: "", toolName: "" };
	return { type: "message_update", usage, assistantMessageEvent: { ...rest, ...named } };
}

/**
 * An event as the wire carries it: without the messages it repeats. A page has every message as an entry, and the
 * assistant's while it is written, so only that one comes with its `message_start` and `message_end`.
 */
export function toWireEvent(event: AgentSessionEvent): WireAgentEvent {
	switch (event.type) {
		case "message_update":
			return toWireUpdate(event);
		case "message_start":
		case "message_end":
			return event.message.role === "assistant" ? event : { ...event, message: { role: event.message.role } };
		case "turn_end": {
			const { message: _, toolResults: __, ...rest } = event;
			return rest;
		}
		case "agent_end":
			return { type: "agent_end", willRetry: event.willRetry };
		default:
			return event;
	}
}

/** The `state` event for fields that changed. JSON drops a field that is `undefined`, so those are named instead. */
export function toStateEvent(changed: Partial<SessionState>): EventBody {
	const fields = Object.entries(changed);
	return {
		type: "state",
		patch: Object.fromEntries(fields.filter(([, value]) => value !== undefined)),
		cleared: fields.flatMap(([key, value]) => (value === undefined ? [key as keyof SessionState] : [])),
	};
}
