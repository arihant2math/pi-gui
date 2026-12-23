// What the Session info pane says that pi's stats don't hold ready: the cost by model, as pi's `/session` breaks it
// down, and how often the session was compacted. Pure functions of the session's entries.

import type { Usage } from "@earendil-works/pi-ai";
import type { SessionEntry } from "../../protocol/session.ts";

/** What one model, or the tools and summaries, cost a session. */
export interface ModelCost {
	/** `provider/model`, or `undefined` for what tools and summaries used themselves. */
	model: string | undefined;
	cost: number;
	tokens: number;
}

/** The model an entry's usage is billed to and that usage; none for an entry that used no model. */
function usageOf(entry: SessionEntry): { model: string | undefined; usage: Usage } | undefined {
	switch (entry.type) {
		case "message": {
			const { message } = entry;
			if (message.role === "assistant") {
				// A router answers under the name of the model it chose.
				return { model: `${message.provider}/${message.responseModel ?? message.model}`, usage: message.usage };
			}
			return message.role === "toolResult" && message.usage ? { model: undefined, usage: message.usage } : undefined;
		}
		case "usage":
			return { model: `${entry.provider}/${entry.model}`, usage: entry.usage };
		case "branch_summary":
		case "compaction":
			return entry.usage ? { model: undefined, usage: entry.usage } : undefined;
		default:
			return undefined;
	}
}

/** The session's cost and tokens by model, the dearest first; every branch counts, as in pi's totals. */
export function costByModel(entries: readonly SessionEntry[]): ModelCost[] {
	const byModel = new Map<string | undefined, ModelCost>();
	for (const entry of entries) {
		const used = usageOf(entry);
		if (used === undefined) continue;
		const { usage } = used;
		const sum = byModel.get(used.model) ?? { model: used.model, cost: 0, tokens: 0 };
		sum.cost += usage.cost.total;
		sum.tokens += usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
		byModel.set(used.model, sum);
	}
	return [...byModel.values()].filter((sum) => sum.cost > 0 || sum.tokens > 0).sort((a, b) => b.cost - a.cost);
}

/**
 * Whether the breakdown says more than the total: several models, or one that isn't the model chosen now (pi's own
 * rule for its `/session`).
 */
export function showsBreakdown(costs: readonly ModelCost[], chosen: string | undefined): boolean {
	return costs.length > 1 || (costs.length === 1 && costs[0]?.model !== chosen);
}

/** How many times the session was compacted. */
export function compactions(entries: readonly SessionEntry[]): number {
	return entries.filter((entry) => entry.type === "compaction").length;
}
