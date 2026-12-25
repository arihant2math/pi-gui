// The model a request names, for the main conversation and the side chat, and the models a session holds as the catalog
// has them now.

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

/** `model` as the catalog has it now, or as it was where the catalog has it no more. */
export function currentModel({ modelRuntime }: AgentSession, model: Model<Api>): Model<Api> {
	return modelRuntime.getModel(model.provider, model.id) ?? model;
}

/**
 * Bring the models `session` holds, the one in use and those it cycles through, up to a catalog read again: each is an
 * object of its own, which keeps the address and the limits it was read with.
 */
export function updateModels(session: AgentSession): void {
	session.setScopedModels(
		session.scopedModels.map((scoped) => ({ ...scoped, model: currentModel(session, scoped.model) })),
	);
	const model = session.model && currentModel(session, session.model);
	if (!model || model === session.model) return;
	session.agent.state.model = model;
	// The model may have lost the level in use: pi takes the nearest it has.
	session.setThinkingLevel(session.thinkingLevel);
}
