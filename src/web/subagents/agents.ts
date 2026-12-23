// A session's subagents as the summary and the list show them (after Pi Roam's plugins/subagents/agents.ts and
// subagents-bar.tsx): grouped by what their runs came to, the newest first, counted, and the summary's words; and the
// few a short menu offers. Pure, over `SessionState.subagents`.

import type { ModelRef, Subagent } from "../../protocol/session.ts";
import { messages } from "./messages.ts";

/** Where a subagent's last run puts it. */
export type Group = "failed" | "running" | "done";

/** The groups in the order the list shows them: what needs the reader first. */
export const GROUPS: readonly Group[] = ["failed", "running", "done"];

/** The group of `agent`. */
export function groupOf(agent: Subagent): Group {
	switch (agent.status) {
		case "failed":
			return "failed";
		case "running":
			return "running";
		case "completed":
			return "done";
	}
}

/** Whether every word of `query` is in `agent`'s description or type, whatever the case. */
function matches(agent: Subagent, query: string): boolean {
	const text = `${agent.description} ${agent.type}`.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.every((word) => text.includes(word));
}

/** `agents` that match `query`, by group, each group's newest run first. */
export function grouped(agents: readonly Subagent[], query: string): Readonly<Record<Group, readonly Subagent[]>> {
	const groups: Record<Group, Subagent[]> = { failed: [], running: [], done: [] };
	for (const agent of agents.toSorted((a, b) => b.startedAt - a.startedAt)) {
		if (matches(agent, query)) groups[groupOf(agent)].push(agent);
	}
	return groups;
}

/** How many subagents a short menu offers, unless more are running. */
const OFFERED = 5;

/** What a short menu offers of `agents`, the newest first: those running, and the latest of the rest while there's room. */
export function offered<A extends Pick<Subagent, "status" | "startedAt">>(agents: readonly A[]): A[] {
	let room = OFFERED - agents.filter((agent) => agent.status === "running").length;
	return agents
		.toSorted((a, b) => b.startedAt - a.startedAt)
		.filter((agent) => agent.status === "running" || room-- > 0);
}

/** How many subagents are in each group. */
export type Counts = Readonly<Record<Group, number>>;

/** `agents` counted by group. */
export function countsOf(agents: readonly Subagent[]): Counts {
	const counts = { failed: 0, running: 0, done: 0 };
	for (const agent of agents) counts[groupOf(agent)]++;
	return counts;
}

/** One of the summary's words after its title; `failed` takes the negative colour. */
export interface SummaryWord {
	key: "running" | "all" | "failed";
	text: string;
}

/** What the summary says after its title: how many run while any does, else how many there are; then how many failed. */
export function summaryWords(counts: Counts): SummaryWord[] {
	const all = counts.running + counts.failed + counts.done;
	const first: SummaryWord =
		counts.running > 0
			? { key: "running", text: messages.runningCount(counts.running) }
			: { key: "all", text: messages.allCount(all) };
	return counts.failed > 0 ? [first, { key: "failed", text: messages.failedCount(counts.failed) }] : [first];
}

/**
 * A subagent's model (`provider/id`) as its row names it, where it differs from the session's: its id, with its
 * provider where the id alone is the session's too. Nothing where it is the session's model or unknown.
 */
export function otherModel(model: string | undefined, main: ModelRef | undefined): string | undefined {
	if (model === undefined || main === undefined || model === `${main.provider}/${main.id}`) return undefined;
	const id = model.slice(model.indexOf("/") + 1);
	return id === main.id ? model : id;
}
