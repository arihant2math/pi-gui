// pi's model catalog and how each provider is signed in, for the model lists and the Providers section.

import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { ModelInfo, ProviderInfo } from "../protocol/methods.ts";

/** Every chat model pi knows, with whether its provider is signed in. */
export function listModels(runtime: ModelRuntime): ModelInfo[] {
	const available = new Set(runtime.getAvailableSnapshot().map((model) => `${model.provider}/${model.id}`));
	return runtime.getModels().map((model) => ({
		provider: model.provider,
		id: model.id,
		name: model.name,
		reasoning: model.reasoning,
		images: model.input.includes("image"),
		contextWindow: model.contextWindow,
		available: available.has(`${model.provider}/${model.id}`),
		thinkingLevels: getSupportedThinkingLevels(model),
		cost: {
			input: model.cost.input,
			output: model.cost.output,
			cacheRead: model.cost.cacheRead,
			cacheWrite: model.cost.cacheWrite,
		},
	}));
}

/** Every provider, the ways to sign in to it, and how it is signed in now. */
export async function listProviders(runtime: ModelRuntime): Promise<ProviderInfo[]> {
	const stored = new Map((await runtime.listCredentials()).map(({ providerId, type }) => [providerId, type]));
	return runtime.getProviders().map(({ id, name, auth }) => {
		const methods: ProviderInfo["methods"] = [];
		if (auth.oauth) methods.push("oauth");
		// A provider without a key prompt takes its key from outside pi only: the environment, a cloud profile.
		if (auth.apiKey?.login) methods.push("api_key");
		const ambient = runtime.getProviderAuthStatus(id).configured ? "environment" : "none";
		return { id, name, methods, auth: stored.get(id) ?? ambient };
	});
}
