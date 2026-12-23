// A model by the name people know it by: the transcript's and the tree's markers name a model as the composer's
// picker does, not by its id.

import { useModels } from "../conversation/composer/footer/models.ts";

/** The name of the model `id` of `provider`; its id until the models are read, and for a model nobody offers now. */
export function useModelName(provider: string, id: string): string {
	const offered = useModels();
	if (offered.kind !== "ready") return id;
	return offered.models.find((model) => model.provider === provider && model.id === id)?.name ?? id;
}
