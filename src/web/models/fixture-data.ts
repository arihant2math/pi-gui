// What the fixtures of the Models, Providers and MCP sections share: a small catalog of providers and models as a
// server would answer them, one provider large enough to need its "Show all".

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ModelDefaults, ModelInfo, ProviderInfo } from "../../protocol/methods.ts";

/** The person's home in the fixtures. */
export const HOME = "/Users/ada";

/** `global.info` as the fixtures answer it. */
export const INFO = {
	version: "0.1.0",
	piVersion: "1.10.0",
	agentDir: `${HOME}/.pi/agent`,
	home: HOME,
	extensions: [],
};

const provider = (id: string, name: string, patch: Partial<ProviderInfo> = {}): ProviderInfo => ({
	id,
	name,
	methods: ["api_key"],
	auth: "none",
	accountLabel: undefined,
	subscription: false,
	source: undefined,
	stale: false,
	...patch,
});

/** The providers: signed in every way there is, and not. */
export const PROVIDERS: ProviderInfo[] = [
	provider("anthropic", "Anthropic", { methods: ["oauth", "api_key"], auth: "oauth", subscription: true }),
	provider("google", "Google", { auth: "api_key" }),
	provider("openrouter", "OpenRouter", {
		methods: ["oauth", "api_key"],
		auth: "environment",
		source: "OPENROUTER_API_KEY",
	}),
	provider("local", "Local", { auth: "environment", source: "models.json" }),
	provider("radius", "Radius", { methods: ["oauth", "api_key"], auth: "oauth", stale: true }),
	provider("openai", "OpenAI", {
		methods: ["oauth", "api_key"],
		subscription: true,
		accountLabel: "Sign in with ChatGPT",
	}),
	provider("github-copilot", "GitHub Copilot", { methods: ["oauth", "api_key"], subscription: true }),
	provider("xai", "xAI", {
		methods: ["oauth", "api_key"],
		subscription: true,
		accountLabel: "Sign in with SuperGrok or X Premium",
	}),
	provider("amazon-bedrock", "Amazon Bedrock", { methods: [] }),
	provider("mistral", "Mistral"),
	provider("groq", "Groq"),
];

const LEVELS: ThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh"];

const model = (providerId: string, id: string, name: string, patch: Partial<ModelInfo> = {}): ModelInfo => ({
	provider: providerId,
	id,
	name,
	reasoning: true,
	images: true,
	contextWindow: 200_000,
	available: PROVIDERS.find((each) => each.id === providerId)?.auth !== "none",
	thinkingLevels: LEVELS,
	cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
	...patch,
});

/** The models: a few per provider, and OpenRouter's long list. */
export const MODELS: ModelInfo[] = [
	model("anthropic", "claude-opus-5-5", "Claude Opus 5.5"),
	model("anthropic", "claude-sonnet-5-5", "Claude Sonnet 5.5"),
	model("anthropic", "claude-haiku-5-5", "Claude Haiku 5.5"),
	model("google", "gemini-4-neon", "Gemini 4 Neon"),
	model("google", "gemini-4-flash", "Gemini 4 Flash", { thinkingLevels: ["off"], reasoning: false }),
	model("local", "qwen-coder-32b", "Qwen Coder 32B", { thinkingLevels: ["off"], reasoning: false, images: false }),
	...Array.from({ length: 140 }, (_, at) =>
		model("openrouter", `vendor-${at % 14}/model-${at}`, `Vendor ${at % 14}: Model ${at}`),
	),
	model("openai", "gpt-6.2-sol", "GPT-6.2 Sol"),
	model("openai", "gpt-6-luna", "GPT-6 Luna"),
	model("xai", "grok-6", "Grok 6"),
	model("mistral", "mistral-large-4", "Mistral Large 4"),
	model("groq", "llama-5-70b", "Llama 5 70B"),
];

/** pi's defaults with a cycle of three, one pinned to a level, and an entry that names nothing. */
export const DEFAULTS: ModelDefaults = {
	enabled: [
		{ provider: "anthropic", id: "claude-opus-5-5", thinkingLevel: undefined },
		{ provider: "google", id: "gemini-4-neon", thinkingLevel: "high" },
		{ provider: "anthropic", id: "claude-haiku-5-5", thinkingLevel: undefined },
	],
	unmatched: ["openai-codex/gpt-6-luna"],
	model: { provider: "anthropic", id: "claude-opus-5-5" },
	start: { provider: "anthropic", id: "claude-opus-5-5" },
	thinkingLevel: "high",
	thinkingLevels: { "anthropic/claude-haiku-5-5": "low" },
	modelsFile: `${HOME}/.pi/agent/models.json`,
	error: undefined,
};
