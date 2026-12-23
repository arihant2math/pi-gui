// The numbers of the figures below the composer: how full the context is, the newest request's cache hit rate, what
// the session cost. From committed state only (the session's stats and the entries), so they change once per commit,
// never per token. After Pi Roam's plugins/transcript/conversation-figures.ts; here pi measures the context itself.

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { SessionState } from "../../../../protocol/session.ts";
import { branchOf } from "../../model/branch.ts";
import type { ConversationState } from "../../model/state.ts";

/** pi-ai's `Usage`: tokens by kind and their cost in dollars. */
export type Usage = AssistantMessage["usage"];

/** A cost by kind, in dollars. */
export type Cost = Usage["cost"];

/** How full the context window is. */
export interface ContextFigure {
	/** The tokens in the context; `undefined` right after a compaction, until the next answer. */
	readonly used: number | undefined;
	readonly size: number;
	/** The part of the window used, 0 to 1; `undefined` with `used`. */
	readonly share: number | undefined;
	/** Near the window's end, where compaction comes: a warning above 70%, negative above 90%. */
	readonly semantic: "neutral" | "warning" | "negative";
}

/** The figures of a conversation. */
export interface Figures {
	/** `undefined` without a model: there is no window to fill. */
	readonly context: ContextFigure | undefined;
	/** The newest request's usage on the current branch; `undefined` before the first answer. */
	readonly last: Usage | undefined;
	/** What the session cost: the answers' cost by kind, and pi's total, which also counts what no answer shows. */
	readonly spent: Cost;
	/** How many times the session's context was compacted, on every branch, as pi counts them. */
	readonly compactions: number;
}

/** The figures of `state`. */
export function figuresOf(
	state: Pick<ConversationState, "entries" | "leafId"> & { session: Pick<SessionState, "stats"> },
): Figures {
	const spent = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: state.session.stats.cost };
	let compactions = 0;
	for (const entry of state.entries) {
		if (entry.type === "compaction") compactions++;
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		const { cost } = entry.message.usage;
		spent.input += cost.input;
		spent.output += cost.output;
		spent.cacheRead += cost.cacheRead;
		spent.cacheWrite += cost.cacheWrite;
	}
	let last: Usage | undefined;
	for (const entry of branchOf(state.entries, state.leafId).toReversed()) {
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		if (promptOf(entry.message.usage) === 0) continue;
		last = entry.message.usage;
		break;
	}
	return { context: contextOf(state.session.stats.contextUsage), last, spent, compactions };
}

function contextOf(usage: SessionState["stats"]["contextUsage"]): ContextFigure | undefined {
	if (usage === undefined || usage.contextWindow <= 0) return undefined;
	const size = usage.contextWindow;
	if (usage.tokens === null) return { used: undefined, size, share: undefined, semantic: "neutral" };
	const share = Math.min(usage.tokens / size, 1);
	return { used: usage.tokens, size, share, semantic: share > 0.9 ? "negative" : share > 0.7 ? "warning" : "neutral" };
}

/** Of a usage's prompt, the share read from the cache (0 to 1); `undefined` for a prompt of no tokens. */
export function cacheHitRate(usage: Usage): number | undefined {
	const prompt = promptOf(usage);
	return prompt === 0 ? undefined : usage.cacheRead / prompt;
}

/** A usage's prompt: its tokens read from the cache, written to it and not cached. */
export function promptOf(usage: Usage): number {
	return usage.input + usage.cacheRead + usage.cacheWrite;
}
