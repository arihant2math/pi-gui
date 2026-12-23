// The service tier: one choice per provider family (OpenAI and Codex, Gemini, Anthropic), put into every request of a
// model that offers it, with the tier the provider says it served and the price of that tier. It does what
// @calesennett/pi-codex-fast and pip/gemini-priority do in the terminal, and the same for Anthropic's fast mode.

import type { Api, AssistantMessage, Model } from "@earendil-works/pi-ai";
import type { ExtensionContext, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { ServiceTier } from "../../../protocol/session.ts";
import type { Feature, HostContext } from "../../feature.ts";
import { type Choice, readChoice, writeChoice } from "./choice.ts";
import { asObject, type Family, familyOf, type Served, type Tier } from "./families.ts";

const LABELS: Record<Tier, string> = {
	standard: "Standard",
	priority: "Priority",
	fast: "Fast",
	ultrafast: "Ultrafast",
};

const NO_TIERS: ServiceTier = { options: [], selected: "", served: undefined };

/** `message` with every part of its cost multiplied by `factor`. */
function priced(message: AssistantMessage, factor: number): AssistantMessage {
	const { cost } = message.usage;
	const input = cost.input * factor;
	const output = cost.output * factor;
	const cacheRead = cost.cacheRead * factor;
	const cacheWrite = cost.cacheWrite * factor;
	const total = input + output + cacheRead + cacheWrite;
	return { ...message, usage: { ...message.usage, cost: { ...cost, input, output, cacheRead, cacheWrite, total } } };
}

function create(): Feature {
	let choice: Choice = { openai: "standard", google: "standard", anthropic: "standard" };
	/** The tier that served the last answer, as far as the provider said. */
	let served: Tier | undefined;
	/** The request in flight: what it asked for, and what its response says it is served at. */
	let request: { asked: Tier; served: Served | undefined } | undefined;

	/** The tier a request to `model` asks for: the family's choice where the model offers it. */
	const tierFor = (family: Family, model: Model<Api>): Tier =>
		family.tiers(model).includes(choice[family.id]) ? choice[family.id] : "standard";

	/** Tell the page what `model` offers; `subscription`: its provider is signed in to without an API key. */
	const publish = (host: HostContext, model: Model<Api> | undefined, subscription: boolean): void => {
		const family = model && familyOf(model);
		const tiers = family ? family.tiers(model) : [];
		const serviceTier: ServiceTier =
			!model || !family || tiers.length === 0
				? NO_TIERS
				: {
						options: [
							{ id: "standard", label: LABELS.standard, note: undefined },
							...tiers.map((tier) => ({
								id: tier,
								label: LABELS[tier],
								note: family.note(tier, { model, subscription }),
							})),
						],
						selected: tierFor(family, model),
						served,
					};
		host.patchState({ serviceTier });
	};

	const extension =
		(host: HostContext): ExtensionFactory =>
		(pi) => {
			const show = (ctx: ExtensionContext) =>
				publish(host, ctx.model, ctx.model !== undefined && ctx.modelRegistry.isUsingOAuth(ctx.model));

			pi.on("session_start", (_event, ctx) => {
				choice = readChoice({ ...pi.getSettings() }, ctx.sessionManager.getEntries());
				served = undefined;
				show(ctx);
			});

			pi.on("model_select", (_event, ctx) => {
				served = undefined;
				show(ctx);
			});

			pi.on("before_provider_request", (event, ctx) => {
				const family = ctx.model && familyOf(ctx.model);
				const payload = asObject(event.payload);
				request = undefined;
				if (!ctx.model || !family || !payload || family.tiers(ctx.model).length === 0) return;
				const asked = tierFor(family, ctx.model);
				request = { asked, served: undefined };
				return asked === "standard" ? undefined : family.ask(payload, asked, ctx.model);
			});

			pi.on("provider_stream_event", (event, ctx) => {
				const family = ctx.model && familyOf(ctx.model);
				if (!ctx.model || !family || !request) return;
				const said = family.served(event.data, request.asked, ctx.model);
				if (!said) return;
				request.served = said;
				if (said.tier === served) return;
				served = said.tier;
				show(ctx);
			});

			pi.on("message_end", ({ message }) => {
				if (message.role !== "assistant" || !request?.served) return;
				const { factor } = request.served;
				request = undefined;
				return factor === 1 ? undefined : { message: priced(message, factor) };
			});
		};

	return {
		name: "service-tier",
		title: "Service tier",
		extension,
		methods: (host) => ({
			"session.setServiceTier": async ({ tier }) => {
				const session = host.session;
				const model = session.model;
				const family = model && familyOf(model);
				const picked = family && (["standard", ...family.tiers(model)] as const).find((each) => each === tier);
				if (!model || !family || !picked) throw new Error("This model doesn't offer that tier.");
				await writeChoice(session, family.id, picked);
				host.announce("settings");
				choice = { ...choice, [family.id]: picked };
				served = undefined;
				publish(host, model, session.modelRuntime.isUsingOAuth(model.provider));
				return null;
			},
		}),
		// A choice made in another session, or by the terminal's extensions, holds here too.
		changed: (host, what) => {
			if (what !== "settings") return;
			const { model, settingsManager, sessionManager, modelRuntime } = host.session;
			choice = readChoice({ ...settingsManager.getSettings() }, sessionManager.getEntries());
			publish(host, model, model !== undefined && modelRuntime.isUsingOAuth(model.provider));
		},
	};
}

/** The service tier feature. */
export const serviceTier: Feature = create();
