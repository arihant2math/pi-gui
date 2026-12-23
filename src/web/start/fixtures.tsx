// The start screen's fixtures: with a folder, where a session can't start, with nobody signed in, and with no folder
// found.

import { App } from "../app/app.tsx";
import { type Answers, fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { fewProjects } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { DEFAULTS, MODELS, PROVIDERS } from "../models/fixture-data.ts";
import { BASE } from "../rail/fixtures.tsx";

const sessions: Answers = {
	"sessions.list": () => fewProjects(),
	"global.models": () => MODELS,
	"global.providers": () => PROVIDERS,
	"global.modelDefaults": () => DEFAULTS,
};

defineFixture({
	id: "start/with a folder",
	render: () => (
		<FixtureWorld answers={{ ...BASE, ...sessions }} href="/?folder=/Users/ann/code/webshop">
			<App />
		</FixtureWorld>
	),
});

defineFixture({
	id: "start/session can't start",
	render: () => (
		<FixtureWorld
			answers={{ ...BASE, ...sessions, "sessions.create": fails("The folder is gone.") }}
			href="/?folder=/Users/ann/code/old-project"
		>
			<App />
		</FixtureWorld>
	),
});

defineFixture({
	id: "start/nobody signed in",
	render: () => (
		<FixtureWorld
			answers={{
				...BASE,
				...sessions,
				"global.models": () => MODELS.map((model) => ({ ...model, available: false })),
				"global.modelDefaults": () => ({ ...DEFAULTS, enabled: undefined, unmatched: [], start: undefined }),
			}}
			href="/?folder=/Users/ann/code/webshop"
		>
			<App />
		</FixtureWorld>
	),
});

defineFixture({
	id: "start/no folder found",
	render: () => (
		<FixtureWorld answers={{ ...BASE, ...sessions, "fs.recentFolders": fails("No home folder.") }}>
			<App />
		</FixtureWorld>
	),
});
