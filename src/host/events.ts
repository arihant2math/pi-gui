// pi's session events in wire form.

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { WireAgentEvent } from "../protocol/session.ts";

/**
 * An event as the wire carries it. A `message_update` drops the message so far, which grows with every delta; a tool
 * call's start keeps the call's id and name, which only that message held. This is what pi's JSON mode sends.
 */
export function toWireEvent(event: AgentSessionEvent): WireAgentEvent {
	if (event.type !== "message_update") return event;
	const usage = (event.message as AssistantMessage).usage;
	const delta = event.assistantMessageEvent;
	if (!("partial" in delta)) return { type: "message_update", usage, assistantMessageEvent: delta };
	const { partial, ...rest } = delta;
	if (rest.type !== "toolcall_start") return { type: "message_update", usage, assistantMessageEvent: rest };
	const call = partial.content[rest.contentIndex];
	const named = call?.type === "toolCall" ? { id: call.id, toolName: call.name } : { id: "", toolName: "" };
	return { type: "message_update", usage, assistantMessageEvent: { ...rest, ...named } };
}
