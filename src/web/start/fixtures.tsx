// The start screen's fixtures: with a folder, while its folder is looked for, and with none found.

import { App } from "../app/app.tsx";
import { fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { fewProjects } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { BASE } from "../rail/fixtures.tsx";

const sessions = { "sessions.list": () => fewProjects() };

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
	id: "start/no folder found",
	render: () => (
		<FixtureWorld answers={{ ...BASE, ...sessions, "fs.recentFolders": fails("No home folder.") }}>
			<App />
		</FixtureWorld>
	),
});
