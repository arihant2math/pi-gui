// What an `agent` or `send_message` call says: its text arguments, its subagent's id, how the run stands and what
// came of it. The arguments are a model's and the result a tool's: both are read as they may be.

import type { SubagentRun } from "../../protocol/session.ts";
import type { Call } from "../conversation/index.ts";
import { failureOf, type Outcome, reportOf, runOf } from "./agent-result.ts";

/** The type of a subagent whose call names none. */
export const DEFAULT_TYPE = "general-purpose";

/** A text argument of `call` that says something. */
export function textArg(call: Call, name: string): string | undefined {
	const value = call.args[name];
	return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** What `call` knows of its subagent's run. */
export interface AgentCall {
	/** The subagent's id: the one a `send_message` names, else the one its run or its result's text says. */
	id: string | undefined;
	/** How the run stands, where the call's details say. */
	run: SubagentRun | undefined;
	/** What came of it; none while it goes on, and for a call that was stopped. */
	outcome: Outcome | undefined;
}

/** `call` as a subagent's run. */
export function agentCall(call: Call): AgentCall {
	const run = runOf(call.details);
	const text = call.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");
	const outcome =
		call.status === "done" ? reportOf(text) : call.status === "failed" ? failureOf(text, run) : undefined;
	return { id: textArg(call, "to") ?? run?.id ?? outcome?.id, run, outcome };
}
