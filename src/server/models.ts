// pi's model catalog, how each provider is signed in, and the models pi starts a session with, for the model lists
// and the Models and Providers sections.

import { homedir } from "node:os";
import { join } from "node:path";
import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import { type ModelRuntime, resolveModelScopeWithDiagnostics, SettingsManager } from "@earendil-works/pi-coding-agent";
import { defaultModelPerProvider, findInitialModel } from "../host/pi-internal.ts";
import { modelRef } from "../host/state.ts";
import type { ModelDefaults, ModelInfo, ProviderInfo } from "../protocol/methods.ts";
import type { ModelRef } from "../protocol/session.ts";

/** Every chat model pi knows, with whether its provider is signed in. */
export function listModels(runtime: ModelRuntime): ModelInfo[] {
	const available = new Set(runtime.getAvailableSnapshot().map((model) => `${model.provider}/${model.id}`));
	return runtime.getModels().map((model) => ({
		...modelRef(model),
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
		const status = runtime.getProviderAuthStatus(id);
		const signedIn = stored.get(id) ?? (status.configured ? "environment" : "none");
		return {
			id,
			name,
			methods,
			auth: signedIn,
			accountLabel: auth.oauth?.loginLabel,
			subscription: auth.oauth?.isSubscription === true,
			source:
				signedIn !== "environment" ? undefined : status.source === "environment" ? status.label : "models.json",
			stale: status.source === "stored" && !status.configured,
		};
	});
}

/** The person's own settings: models are chosen for every folder alike. */
function ownSettings(agentDir: string): SettingsManager {
	return SettingsManager.create(homedir(), agentDir, { projectTrusted: false });
}

/** Write what was set, and say so when the file didn't take it. */
async function save(settings: SettingsManager): Promise<void> {
	await settings.flush();
	const [failed] = settings.drainErrors();
	if (failed) throw failed.error;
}

/** The models `patterns` name among those that can be used now, as pi resolves `enabledModels`. */
function resolve(patterns: string[], runtime: ModelRuntime) {
	return resolveModelScopeWithDiagnostics(patterns, runtime, { signal: AbortSignal.timeout(15_000) });
}

/** What pi starts a session with, and what is wrong with `models.json` when it is. */
export async function readModelDefaults(runtime: ModelRuntime, agentDir: string): Promise<ModelDefaults> {
	const settings = ownSettings(agentDir);
	const patterns = settings.getEnabledModels();
	const scope = patterns === undefined ? undefined : await resolve(patterns, runtime);
	const provider = settings.getDefaultProvider();
	const id = settings.getDefaultModel();
	// As a host starts a session (`host/runtime.ts`): the default if the list holds it, else the list's first, and
	// without a list whatever pi itself starts on.
	const listed = scope?.scopedModels.map(({ model }) => model) ?? [];
	const start =
		listed.find((model) => model.provider === provider && model.id === id) ??
		listed[0] ??
		(
			await findInitialModel({
				scopedModels: [],
				isContinuing: false,
				defaultProvider: provider,
				defaultModelId: id,
				modelRuntime: runtime,
			})
		).model;
	return {
		enabled: scope?.scopedModels.map(({ model, thinkingLevel }) => ({
			provider: model.provider,
			id: model.id,
			thinkingLevel,
		})),
		unmatched: scope?.diagnostics.filter(({ code }) => code === "no-match").map(({ pattern }) => pattern) ?? [],
		model: provider !== undefined && id !== undefined ? { provider, id } : undefined,
		start: start && { provider: start.provider, id: start.id },
		thinkingLevel: settings.getDefaultThinkingLevel(),
		thinkingLevels: settings.getAllModelThinkingLevels(),
		modelsFile: join(agentDir, "models.json"),
		// pi ends its words with the file's path, which the page shows by itself.
		error: runtime.getError()?.replace(/\s*File: .*$/s, ""),
	};
}

/**
 * Save the model new sessions start on. While `enabledModels` lists models and this one is not among them, it joins
 * the list, as when pi saves a default: a session starts on the default only if the list holds it.
 */
export async function saveDefaultModel(
	runtime: ModelRuntime,
	agentDir: string,
	provider: string,
	id: string,
): Promise<void> {
	if (!runtime.getModel(provider, id)) throw new Error(`There is no model ${provider}/${id}.`);
	const settings = ownSettings(agentDir);
	settings.setDefaultModelAndProvider(provider, id);
	const patterns = settings.getEnabledModels();
	if (patterns?.length) {
		const { scopedModels } = await resolve(patterns, runtime);
		const listed = scopedModels.some(({ model }) => model.provider === provider && model.id === id);
		if (!listed) settings.setEnabledModels([...patterns, `${provider}/${id}`]);
	}
	await save(settings);
}

/**
 * After a sign-in to `provider`: when the saved default model can't be used (there is none, or its provider isn't
 * signed in), the provider's own default becomes it, as pi chooses a model after `/login` when none was chosen.
 * Answers that model, or nothing when the default stays as it is.
 */
export async function defaultAfterSignIn(
	runtime: ModelRuntime,
	agentDir: string,
	provider: string,
): Promise<ModelRef | undefined> {
	const settings = ownSettings(agentDir);
	const usable = runtime.getAvailableSnapshot();
	const saved = { provider: settings.getDefaultProvider(), id: settings.getDefaultModel() };
	if (usable.some((model) => model.provider === saved.provider && model.id === saved.id)) return undefined;
	const offered = usable.filter((model) => model.provider === provider);
	const preferred = defaultModelPerProvider[provider];
	// pi's rule: the provider's named default, and for Radius, whose catalog is the account's, its first model.
	const model = offered.find((each) => each.id === preferred) ?? (provider === "radius" ? offered[0] : undefined);
	if (!model) return undefined;
	await saveDefaultModel(runtime, agentDir, model.provider, model.id);
	return modelRef(model);
}
