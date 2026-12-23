// Whether the session's model runs on an Anthropic subscription, where pi warns that use from an app like this one
// is billed per token as extra usage. Only the fact, by pi's own test (`maybeWarnAboutAnthropicSubscriptionAuth` in
// its interactive mode): the page says the warning, under pi's `warnings.anthropicExtraUsage` setting.

import type { ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { Feature, HostContext } from "../../feature.ts";

/** How a subscription's token begins when it is used as an API key. */
const SUBSCRIPTION_KEY = "sk-ant-oat";

async function onSubscription(host: HostContext): Promise<boolean> {
	const { model, modelRuntime } = host.session;
	if (model?.provider !== "anthropic") return false;
	try {
		if ((await modelRuntime.checkAuth("anthropic"))?.type === "oauth") return true;
		const key = (await modelRuntime.getAuth("anthropic"))?.auth.apiKey;
		return typeof key === "string" && key.startsWith(SUBSCRIPTION_KEY);
	} catch {
		// A sign-in that can't be read warns of nothing.
		return false;
	}
}

function read(host: HostContext): void {
	void onSubscription(host).then((extraUsage) => host.patchState({ extraUsage }));
}

const extension =
	(host: HostContext): ExtensionFactory =>
	(pi) => {
		pi.on("session_start", () => read(host));
		pi.on("model_select", () => read(host));
	};

/** Tells the page when the session's model is used on an Anthropic subscription. */
export const extraUsage: Feature = {
	name: "extra-usage",
	extension,
	changed: (host, what) => {
		if (what === "auth") read(host);
	},
};
