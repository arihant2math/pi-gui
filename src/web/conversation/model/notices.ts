// pi's opt-in notices and its extra-usage warning, as the transcript's rows say them: what a request paid again
// for after a cache miss, what warming the cache cost, what a summary cost, the reasoning a provider left out.
// Derived from the entries with pi's own rules (its core/cache-stats.ts and interactive-mode.ts), never kept.

import type { AssistantMessage, Usage } from "@earendil-works/pi-ai";
import type { SessionEntry } from "../../../protocol/session.ts";

/** Which notices a transcript shows, and what they need beyond the entries. */
export interface NoticeChoice {
	readonly cacheMisses: boolean;
	readonly cacheWarming: boolean;
	readonly compactionCosts: boolean;
	readonly reasoningDrops: boolean;
	/** Dollars per million tokens read from a model's cache, where the page knows the model. */
	readonly cacheReadPrice: (provider: string, model: string) => number | undefined;
	/** The key of the row the extra-usage warning stands after, once it is due. */
	readonly extraUsageAfter: string | undefined;
}

/** No notice at all. */
export const NO_NOTICES: NoticeChoice = {
	cacheMisses: false,
	cacheWarming: false,
	compactionCosts: false,
	reasoningDrops: false,
	cacheReadPrice: () => undefined,
	extraUsageAfter: undefined,
};

/** What a notice row says. */
export type Notice =
	| {
			readonly type: "cacheMiss";
			readonly tokens: number;
			/** Dollars paid beyond what reading the cache would have cost. */
			readonly cost: number;
			/** What explains it: the model changed, or the cache went cold over this many minutes. */
			readonly after: "switch" | number | undefined;
	  }
	| { readonly type: "cacheWarmed"; readonly cost: number; readonly note: string | undefined }
	| {
			readonly type: "summaryCost";
			readonly of: "compaction" | "branch";
			readonly tokens: number;
			readonly cost: number;
	  }
	| {
			readonly type: "reasoningDropped";
			readonly provider: string;
			readonly what: "thinking" | "reasoning";
			readonly count: number;
			readonly reasons: readonly string[];
	  }
	| { readonly type: "extraUsage" };

/** How long a provider keeps a prompt cache warm: a longer gap is worth naming as a miss's cause. */
const CACHE_TTL_MS = 5 * 60 * 1000;
/** A miss at or below this is the grain of the cache's breakpoints. */
const NOISE_FLOOR_TOKENS = 1024;
/** A miss below both of these is not worth a line. */
const WORTH_TOKENS = 20_000;
const WORTH_DOLLARS = 0.1;

interface PreviousRequest {
	promptTokens: number;
	model: string;
	at: number;
	/** Whether any request so far reported cache activity: without it a provider has no cache to miss. */
	cached: boolean;
}

function promptOf(usage: Usage): number {
	return usage.input + usage.cacheRead + usage.cacheWrite;
}

/**
 * The cache misses worth a line, by the answer that paid for them: the tokens of the request before that were not
 * read from the cache again. `entries` in file order, as pi scans them.
 */
export function cacheMisses(
	entries: readonly SessionEntry[],
	cacheReadPrice: NoticeChoice["cacheReadPrice"],
): ReadonlyMap<AssistantMessage, Extract<Notice, { type: "cacheMiss" }>> {
	const misses = new Map<AssistantMessage, Extract<Notice, { type: "cacheMiss" }>>();
	let before: PreviousRequest | undefined;
	for (const entry of entries) {
		if (entry.type === "compaction" || entry.type === "branch_summary") {
			// The context changed on purpose: the next prompt is new, not billed again.
			before = undefined;
		} else if (entry.type === "usage" && entry.kind === "cache_warm") {
			const promptTokens = promptOf(entry.usage);
			if (promptTokens > 0) {
				before = {
					promptTokens,
					model: `${entry.provider}/${entry.model}`,
					at: Date.parse(entry.timestamp),
					cached: true,
				};
			}
		} else if (entry.type === "message" && entry.message.role === "assistant") {
			const { message } = entry;
			const miss = missOf(before, message, cacheReadPrice);
			if (miss !== undefined) misses.set(message, miss);
			const promptTokens = promptOf(message.usage);
			if (promptTokens > 0) {
				before = {
					promptTokens,
					model: servedBy(message),
					at: message.timestamp,
					cached: before?.cached === true || message.usage.cacheRead + message.usage.cacheWrite > 0,
				};
			}
		}
	}
	return misses;
}

/** The model that served a request: cache entries belong to it. */
function servedBy(message: AssistantMessage): string {
	return `${message.provider}/${message.responseModel ?? message.model}`;
}

function missOf(
	before: PreviousRequest | undefined,
	message: AssistantMessage,
	cacheReadPrice: NoticeChoice["cacheReadPrice"],
): Extract<Notice, { type: "cacheMiss" }> | undefined {
	if (message.stopReason === "aborted" || message.stopReason === "error") return undefined;
	const { usage } = message;
	const promptTokens = promptOf(usage);
	if (before === undefined || promptTokens <= 0) return undefined;
	if (usage.cacheRead + usage.cacheWrite === 0 && !before.cached) return undefined;
	const tokens = Math.min(before.promptTokens, promptTokens) - usage.cacheRead;
	if (tokens <= NOISE_FLOOR_TOKENS) return undefined;
	// What the missed tokens cost at the rate paid (input and cache writes) beyond the rate of a cache read.
	const paidTokens = usage.input + usage.cacheWrite;
	const paid = paidTokens > 0 ? (usage.cost.input + usage.cost.cacheWrite) / paidTokens : 0;
	const read =
		usage.cacheRead > 0
			? usage.cost.cacheRead / usage.cacheRead
			: (cacheReadPrice(message.provider, message.model) ?? 0) / 1_000_000;
	const cost = tokens * Math.max(0, paid - read);
	if (tokens < WORTH_TOKENS && cost < WORTH_DOLLARS) return undefined;
	const idle = Math.max(0, message.timestamp - before.at);
	const after =
		servedBy(message) !== before.model ? "switch" : idle >= CACHE_TTL_MS ? Math.round(idle / 60_000) : undefined;
	return { type: "cacheMiss", tokens, cost, after };
}

/** What a compaction's or a branch summary's own request cost, where pi kept its usage. */
export function summaryCost(
	entry: Extract<SessionEntry, { type: "compaction" | "branch_summary" }>,
): Extract<Notice, { type: "summaryCost" }> | undefined {
	const { usage } = entry;
	if (usage === undefined) return undefined;
	return {
		type: "summaryCost",
		of: entry.type === "compaction" ? "compaction" : "branch",
		tokens: promptOf(usage) + usage.output,
		cost: usage.cost.total,
	};
}

/** The diagnostics in which a provider lists the reasoning it withheld from a request, by their type. */
const DROPS: Record<string, { provider: string; dropped: string; what: "thinking" | "reasoning" }> = {
	anthropic_input_transformations: { provider: "Anthropic", dropped: "thinking_dropped", what: "thinking" },
	openai_input_transformations: { provider: "OpenAI", dropped: "reasoning", what: "reasoning" },
};

/** The reasoning a provider left out of the request that `message` answers, as its diagnostics count it. */
export function droppedReasoning(message: AssistantMessage): Extract<Notice, { type: "reasoningDropped" }> | undefined {
	for (const diagnostic of message.diagnostics ?? []) {
		const kind = DROPS[diagnostic.type];
		// A diagnostic's details are a session's own JSON: read with care.
		const listed: unknown = diagnostic.details?.transformations;
		if (kind === undefined || !Array.isArray(listed)) continue;
		const dropped = listed.filter(
			(each): each is { type: string; reason?: unknown } =>
				typeof each === "object" && each !== null && (each as { type?: unknown }).type === kind.dropped,
		);
		if (dropped.length === 0) continue;
		const reasons = new Set(dropped.flatMap(({ reason }) => (typeof reason === "string" ? [reason] : [])));
		return {
			type: "reasoningDropped",
			provider: kind.provider,
			what: kind.what,
			count: dropped.length,
			reasons: [...reasons],
		};
	}
	return undefined;
}
