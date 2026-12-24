// The model a request names, for the main conversation and the side chat.

import type { Api, Model } from "@earendil-works/pi-ai";
import type { AgentSession } from "@earendil-works/pi-coding-agent";

/**
 * The model `id` of `provider`. The page offers what `models.json` holds now, so one the session doesn't know may have
 * been added since it started: the file is read again before the model is refused.
 */
export async function findModel({ modelRuntime }: AgentSession, provider: string, id: string): Promise<Model<Api>> {
	const known = modelRuntime.getModel(provider, id);
	if (known) return known;
	await modelRuntime.refresh({ allowNetwork: false });
	const added = modelRuntime.getModel(provider, id);
	if (!added) throw new Error(`There is no model ${provider}/${id}.`);
	return added;
}
