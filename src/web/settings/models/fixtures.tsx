// The Models section's fixtures: a cycle of three with a default and a pinned level, every model in the cycle, a
// models.json pi couldn't read, nobody signed in, loading and failed. A change is taken as the server takes it, so
// the switches, the order and the default can be tried.

import { useState } from "react";
import type { ModelDefaults } from "../../../protocol/methods.ts";
import { type Answers, fails } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { DEFAULTS, INFO, MODELS, PROVIDERS } from "../../models/fixture-data.ts";
import { SettingsModal } from "../settings-modal.tsx";

/** The section over a server that keeps `initial` and takes changes of it. */
function Section({ initial, models = MODELS }: { initial: ModelDefaults; models?: typeof MODELS }) {
	const [answers] = useState<Answers>(() => {
		let defaults = initial;
		return {
			"global.info": () => INFO,
			"global.models": () => models,
			"global.providers": () => PROVIDERS,
			"global.modelDefaults": () => defaults,
			"global.setDefaultModel": ({ provider, id }) => {
				defaults = { ...defaults, model: { provider, id } };
				return null;
			},
			"global.setSetting": ({ key, value }) => {
				if (key === "modelThinkingLevels") defaults = { ...defaults, thinkingLevels: (value ?? {}) as never };
				if (key !== "enabledModels") return null;
				// As the server resolves the patterns: `provider/id`, with a pinned level after a colon.
				const patterns = value as string[] | null;
				const known = new Set(models.filter((each) => each.available).map((each) => `${each.provider}/${each.id}`));
				const named = (patterns ?? []).map((pattern) => {
					const [, key = pattern, level] =
						/^(.*?)(?::(off|minimal|low|medium|high|xhigh|max))?$/.exec(pattern) ?? [];
					return { pattern, key, level };
				});
				defaults = {
					...defaults,
					enabled:
						patterns === null
							? undefined
							: named
									.filter(({ key }) => known.has(key))
									.map(({ key, level }) => ({
										provider: key.slice(0, key.indexOf("/")),
										id: key.slice(key.indexOf("/") + 1),
										thinkingLevel: level as never,
									})),
					unmatched: named.filter(({ key }) => !known.has(key)).map(({ pattern }) => pattern),
				};
				return null;
			},
		};
	});
	return (
		<FixtureWorld answers={answers} href="/?settings=models">
			<SettingsModal />
		</FixtureWorld>
	);
}

defineFixture({ id: "settings/models", render: () => <Section initial={DEFAULTS} /> });
defineFixture({
	id: "settings/models every model",
	render: () => <Section initial={{ ...DEFAULTS, enabled: undefined, unmatched: [], thinkingLevels: {} }} />,
});
defineFixture({
	id: "settings/models broken file",
	render: () => (
		<Section
			initial={{
				...DEFAULTS,
				error: "Failed to parse models.json: Expected property name or '}' in JSON at position 2 (line 1 column 3)",
			}}
		/>
	),
});
defineFixture({
	id: "settings/models nobody signed in",
	render: () => (
		<Section
			initial={{ ...DEFAULTS, enabled: undefined, unmatched: [], model: undefined, thinkingLevels: {} }}
			models={MODELS.map((model) => ({ ...model, available: false }))}
		/>
	),
});
defineFixture({
	id: "settings/models loading",
	render: () => (
		<FixtureWorld answers={{ "global.info": () => INFO }} href="/?settings=models">
			<SettingsModal />
		</FixtureWorld>
	),
});
defineFixture({
	id: "settings/models failed",
	render: () => (
		<FixtureWorld
			answers={{
				"global.models": fails("Couldn't list the models."),
				"global.providers": fails("Couldn't list the providers."),
				"global.modelDefaults": fails("Couldn't read the model settings."),
			}}
			href="/?settings=models"
		>
			<SettingsModal />
		</FixtureWorld>
	),
});
