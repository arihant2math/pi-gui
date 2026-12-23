// The cards of the two subagent tools. `agent` starts a subagent and reads as any step: "Ran explore: Find the config
// loader", its type and what it is for. `send_message` continues one, named as its own call named it where the page
// has seen it. Under a step's title: what the subagent does now, why it failed, or what it was told.
// Their steps are in `agent-detail.tsx`.

import { type Call, defineToolCard, type Label } from "../conversation/index.ts";
import { agentCall, DEFAULT_TYPE, textArg } from "./agent-call.ts";
import { AgentDetail, MessageDetail, OpenAgentAction } from "./agent-detail.tsx";
import { runOf } from "./agent-result.ts";
import { knownAgent } from "./known-agents.ts";
import { messages } from "./messages.ts";

function agentLabel(call: Call, verb: string, unnamed: string): Label {
	const description = textArg(call, "description");
	const type = textArg(call, "subagent_type");
	// Without what it is for, its arguments are still being written; and while they are, its type may yet come.
	if (description === undefined || (type === undefined && call.status === "writing")) {
		return { kind: "agent", verb: unnamed };
	}
	return { kind: "agent", verb, object: messages.typed(type ?? DEFAULT_TYPE, description) };
}

function messageLabel(call: Call, session: string, verb: string, unnamed: string): Label {
	const to = textArg(call, "to");
	if (to === undefined) return { kind: "agent", verb: unnamed };
	// Its own details name the subagent; one recorded by pi in a terminal is named as the page has seen it listed.
	const run = runOf(call.details);
	if (run?.description !== undefined)
		return { kind: "agent", verb, object: messages.typed(run.agentType, run.description) };
	const agent = knownAgent(session, to);
	// One the page never saw listed is "a subagent": its id says nothing to a reader.
	if (agent === undefined) return { kind: "agent", verb: unnamed };
	return { kind: "agent", verb, object: messages.typed(agent.type, agent.description) };
}

/** A text's first line that says something. */
function firstLine(text: string | undefined): string | undefined {
	return text
		?.split("\n")
		.find((line) => line.trim() !== "")
		?.trim();
}

/** A step's second line: the subagent's latest action while it runs, why it failed, else what the call told it. */
function secondLine(call: Call, told: string | undefined): string | undefined {
	const { run, outcome } = agentCall(call);
	if (outcome?.kind === "failure") return firstLine(outcome.reason);
	return (outcome === undefined ? run?.lastAction : undefined) ?? firstLine(told);
}

defineToolCard("agent", {
	describe: (call) => agentLabel(call, messages.ran, messages.ranNothing),
	running: (call) => agentLabel(call, messages.running, messages.runningNothing),
	// What it is for is in its title: its prompt would say it again.
	description: (call) => secondLine(call, undefined) ?? "",
	summary: messages.ranAgents,
	detail: AgentDetail,
	action: OpenAgentAction,
});

defineToolCard("send_message", {
	describe: (call, place) => messageLabel(call, place.session, messages.messaged, messages.messagedNothing),
	running: (call, place) => messageLabel(call, place.session, messages.messaging, messages.messagingNothing),
	description: (call) => secondLine(call, textArg(call, "message")) ?? "",
	summary: messages.messagedAgents,
	detail: MessageDetail,
	action: OpenAgentAction,
});
