// The Models section's models: every one pi knows, by provider, in the shape the model picker's search ranks
// (`ListedModel`), the signed-in providers' apart from the rest. Pure.

import type { ModelInfo } from "../../../protocol/methods.ts";
import { type ListedModel, type ModelGroup, modelKey } from "../../conversation/composer/footer/model-list.ts";
import { folded } from "../../conversation/composer/footer/search.ts";

/** The section's models: `usable` are those of providers that are signed in, `rest` the others'. */
export interface Listing {
	usable: readonly ModelGroup[];
	rest: readonly ModelGroup[];
}

/** `models` by provider, each provider's by name, the providers by name; a provider is in `usable` or in `rest`. */
export function listing(models: readonly ModelInfo[], providerNames: ReadonlyMap<string, string>): Listing {
	const byProvider = new Map<string, ListedModel[]>();
	for (const info of models) {
		const providerLabel = providerNames.get(info.provider) ?? info.provider;
		const group = byProvider.get(info.provider) ?? [];
		byProvider.set(info.provider, group);
		group.push({
			key: modelKey(info),
			providerLabel,
			info,
			nameText: folded(info.name),
			idText: folded(info.id),
			accountText: folded(providerLabel),
			providerText: folded(info.provider),
		});
	}
	const groups = [...byProvider]
		.map(([provider, group]) => ({
			provider,
			providerLabel: (group[0] as ListedModel).providerLabel,
			models: group.sort((a, b) => a.info.name.localeCompare(b.info.name) || a.info.id.localeCompare(b.info.id)),
		}))
		.sort((a, b) => a.providerLabel.localeCompare(b.providerLabel));
	// A provider is signed in or not as a whole.
	const signedIn = (group: ModelGroup) => group.models.some((model) => model.info.available);
	return { usable: groups.filter(signedIn), rest: groups.filter((group) => !signedIn(group)) };
}
