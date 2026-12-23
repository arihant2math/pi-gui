// The three provider families that serve requests at more than one tier, and each one's rules: which models offer
// which tier, what a request asks for it with, what the response says was served, and what it costs.
//
// OpenAI's rules are those of @calesennett/pi-codex-fast (extensions/codex-fast.ts), Gemini's those of
// pip/gemini-priority (index.ts); Anthropic's are its fast mode as documented at
// https://platform.claude.com/docs/en/build-with-claude/fast-mode.

import type { Api, Model } from "@earendil-works/pi-ai";

/** A provider family with tiers. */
export type FamilyId = "openai" | "google" | "anthropic";

/** A tier by the name its provider gives it. Every family has the standard one. */
export type Tier = "standard" | "priority" | "fast" | "ultrafast";

/** A request body as pi's provider adapter is about to send it. */
export type Payload = Record<string, unknown>;

/** What a family's rules are given about the model in use. */
export interface Use {
	model: Model<Api>;
	/** Signed in with a subscription instead of an API key. */
	subscription: boolean;
}

/** One family's rules. */
export interface Family {
	id: FamilyId;
	/** The tiers `model` offers above the standard one, lowest first. */
	tiers(model: Model<Api>): Tier[];
	/** What choosing `tier` costs, in a few words. */
	note(tier: Tier, use: Use): string;
	/** `payload` asking for `tier`, which is not the standard one. */
	ask(payload: Payload, tier: Tier, model: Model<Api>): Payload;
	/** What a raw event of the provider's stream says about the tier of a request that asked for `asked`, if anything. */
	served(event: unknown, asked: Tier, model: Model<Api>): Served | undefined;
}

/** The tier a request was served at. */
export interface Served {
	tier: Tier;
	/** What pi's price for the answer is still to be multiplied by: pi prices some tiers itself, most not. */
	factor: number;
}

/** `value` as an object, if it is one. */
export function asObject(value: unknown): Record<string, unknown> | undefined {
	return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

const times = (factor: number) => `${factor}× the price`;

function bothProviders(...models: string[]): string[] {
	return models.flatMap((model) => [`openai/${model}`, `openai-codex/${model}`]);
}

const OPENAI_FAST = bothProviders(
	"gpt-5.4",
	"gpt-5.5",
	"gpt-5.6-sol",
	"gpt-5.6-terra",
	"gpt-5.6-luna",
	"gpt-6-astra",
	"gpt-6-sol",
	"gpt-6-luna",
	"gpt-6.1-sol",
	"gpt-6.1-terra",
	"gpt-6.2-sol",
	"gpt-6.2-astra",
	"gpt-6.3-astra",
);
const OPENAI_ULTRAFAST = [
	"openai/gpt-5.6-sol",
	...bothProviders("gpt-6-astra", "gpt-6.1-sol", "gpt-6.2-sol", "gpt-6.2-astra"),
];

// https://developers.openai.com/api/docs/pricing: Fast is twice the standard rate (2.5 times for GPT-5.5), Ultrafast
// six times, and three times for the GPT-6.2 models until their promotion ends.
const ULTRAFAST_PROMOTION_ENDS = Date.parse("2027-03-01T00:00:00-08:00");

function fastFactor(model: Model<Api>): number {
	return model.id === "gpt-5.5" ? 2.5 : 2;
}

function ultrafastFactor(model: Model<Api>): number {
	return model.id.startsWith("gpt-6.2-") && Date.now() < ULTRAFAST_PROMOTION_ENDS ? 3 : 6;
}

const openai: Family = {
	id: "openai",
	tiers: (model) => {
		const name = `${model.provider}/${model.id}`;
		return [
			...(OPENAI_FAST.includes(name) ? (["fast"] as const) : []),
			...(OPENAI_ULTRAFAST.includes(name) ? (["ultrafast"] as const) : []),
		];
	},
	note: (tier, { model, subscription }) =>
		subscription
			? "Uses your plan's limits faster"
			: times(tier === "ultrafast" ? ultrafastFactor(model) : fastFactor(model)),
	ask: (payload, tier) => ({ ...payload, service_tier: tier === "ultrafast" ? "ultrafast" : "priority" }),
	served: (event, asked, model) => {
		const { type, response } = asObject(event) ?? {};
		if (type !== "response.completed" && type !== "response.incomplete") return undefined;
		const codex = model.api === "openai-codex-responses";
		const factor = { standard: 1, priority: 1, fast: fastFactor(model), ultrafast: ultrafastFactor(model) };
		switch (asObject(response)?.service_tier) {
			case "ultrafast":
				return { tier: "ultrafast", factor: factor.ultrafast };
			// pi prices an answer the response calls "priority" itself, and one it calls "fast" unless Codex wrote it.
			case "priority":
				return { tier: "fast", factor: 1 };
			case "fast":
				return { tier: "fast", factor: codex ? factor.fast : 1 };
			// The API says this of a request it served, and billed, as standard after all. Codex says it of every
			// request, so there what was asked stands, as in pi's own pricing.
			case "default":
				return codex ? { tier: asked, factor: factor[asked] } : { tier: "standard", factor: 1 };
			default:
				return undefined;
		}
	},
};

// https://ai.google.dev/gemini-api/docs/priority-inference#supported-models
const GEMINI_PRIORITY = new Set([
	"gemini-4-carbon",
	"gemini-4-argon",
	"gemini-4-neon",
	"gemini-4-hydrogen",
	"gemini-3.8-flash",
	"gemini-3.6-flash",
	"gemini-3.5-flash-lite",
	"gemini-3.1-flash-lite",
	"gemini-3.1-pro-preview",
	"gemini-3-flash-preview",
	"gemini-2.5-pro",
	"gemini-2.5-flash",
	"gemini-2.5-flash-lite",
]);

// Priority rates are 1.8 times standard for every supported model. pi prices Gemini usage at standard rates
// whatever tier served the request.
const GEMINI_PRIORITY_FACTOR = 1.8;

const google: Family = {
	id: "google",
	tiers: (model) => (GEMINI_PRIORITY.has(model.id) ? ["priority"] : []),
	note: () => times(GEMINI_PRIORITY_FACTOR),
	ask: (payload) => ({ ...payload, config: { ...asObject(payload.config), serviceTier: "priority" } }),
	// A streamed response says its tier only in the usage of its last chunk. Priority traffic over the limit is
	// served, and billed, as standard.
	served: (event) => {
		const tier = asObject(asObject(event)?.usageMetadata)?.serviceTier;
		if (typeof tier !== "string") return undefined;
		return tier === "priority" ? { tier, factor: GEMINI_PRIORITY_FACTOR } : { tier: "standard", factor: 1 };
	},
};

// https://platform.claude.com/docs/en/build-with-claude/fast-mode#feature-availability. Claude Opus 5's fast mode is a
// research preview that also needs a beta flag.
const CLAUDE_FAST = new Set(["claude-fable-5-2", "claude-mythos-5-2", "claude-opus-5-5", "claude-opus-5"]);
const CLAUDE_FAST_BETA: Record<string, string> = { "claude-opus-5": "fast-mode-2026-02-01" };

// Fast mode is twice the standard rate on every model that has it, cache reads and writes included. pi prices
// Anthropic usage at standard rates.
const CLAUDE_FAST_FACTOR = 2;

const anthropic: Family = {
	id: "anthropic",
	tiers: (model) => (CLAUDE_FAST.has(model.id) ? ["fast"] : []),
	// A subscription pays for fast mode from its usage credits, never from the plan's included usage.
	note: (_tier, { subscription }) =>
		subscription ? `${times(CLAUDE_FAST_FACTOR)}, from usage credits` : times(CLAUDE_FAST_FACTOR),
	ask: (payload, _tier, model) => {
		const beta = CLAUDE_FAST_BETA[model.id];
		const betas = Array.isArray(payload.betas) ? payload.betas : [];
		return { ...payload, speed: "fast", ...(beta ? { betas: [...betas, beta] } : {}) };
	},
	// The usage of the stream's first and last events names the speed the request runs at.
	served: (event) => {
		const { message, usage } = asObject(event) ?? {};
		const speed = (asObject(usage) ?? asObject(asObject(message)?.usage))?.speed;
		if (typeof speed !== "string") return undefined;
		return speed === "fast" ? { tier: speed, factor: CLAUDE_FAST_FACTOR } : { tier: "standard", factor: 1 };
	},
};

/** The family `model` belongs to, if its provider has tiers at all. */
export function familyOf(model: Model<Api>): Family | undefined {
	switch (model.provider) {
		case "openai":
		case "openai-codex":
			return openai;
		case "google":
			return google;
		case "anthropic":
			return anthropic;
		default:
			return undefined;
	}
}
