// What an `agent` or `send_message` call came to, read from its result: the subagent's report without the note the
// tool appends for the model, or why it failed and what it had written until then. The call's details say how the
// run stands (`SubagentRun`); a session recorded by pi in a terminal has failed calls with the text alone, so the id
// and the reason are read from the text where the details say nothing. All of it is a tool's, read at a trust
// boundary.

import type { SubagentRun } from "../../protocol/session.ts";

/** The note a result ends with: "[agent a1b2c3d · explore · 3 tool calls · 12s. …]". It holds no "]". */
const NOTE = /\s*\[agent (\w+) · [^\]]*\]\s*$/;

/** How a failed call's text begins: "Agent a1b2c3d (Find the config loader) failed: ". */
const FAILED = /^Agent (\w+) \(.*?\) failed: /s;

/** What stands between why a run failed and what it had written. */
const PARTIAL = "\n\n(partial output before the failure)\n";

/** A call's details as a subagent's run, where they are one. */
export function runOf(details: unknown): SubagentRun | undefined {
	if (typeof details !== "object" || details === null) return undefined;
	const run = details as Partial<SubagentRun>;
	const whole =
		typeof run.id === "string" &&
		typeof run.agentType === "string" &&
		typeof run.startedAt === "number" &&
		typeof run.toolCalls === "number" &&
		typeof run.cost === "number";
	return whole ? (run as SubagentRun) : undefined;
}

/** A finished call: its subagent's id where the text names it, and the report. */
export interface Report {
	kind: "report";
	id: string | undefined;
	report: string;
}

/** A failed call: its subagent's id, why it failed, and what the subagent had written until then. */
export interface Failure {
	kind: "failure";
	id: string | undefined;
	reason: string;
	partial: string | undefined;
}

/** What a call came to. */
export type Outcome = Report | Failure;

/** A finished call's `text` as the subagent's report, without the tool's note. */
export function reportOf(text: string): Report {
	const note = NOTE.exec(text);
	return { kind: "report", id: note?.[1], report: note === null ? text.trim() : text.slice(0, note.index).trim() };
}

/** A failed call's `text` as why it failed and what the subagent had written; `run`'s reason where it has one. */
export function failureOf(text: string, run: SubagentRun | undefined): Failure {
	const note = NOTE.exec(text);
	const head = FAILED.exec(text);
	const body = text.slice(head?.[0].length ?? 0, note?.index ?? text.length);
	const cut = body.indexOf(PARTIAL);
	const reason = (cut === -1 ? body : body.slice(0, cut)).trim();
	const partial = cut === -1 ? "" : body.slice(cut + PARTIAL.length).trim();
	return {
		kind: "failure",
		id: run?.id ?? head?.[1] ?? note?.[1],
		reason: run?.error ?? reason,
		partial: partial === "" ? undefined : partial,
	};
}
