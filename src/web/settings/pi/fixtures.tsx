// The General section's fixtures: the person's settings over the start screen, a project's over a session, a
// settings.json pi couldn't read, loading and failed, and the changelog's sheet.

import { TuneIcon } from "@earendil-works/elanor-icons-react/tune";
import { useEffect } from "react";
import type { ModelInfo } from "../../../protocol/methods.ts";
import { type Answers, fails } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { SettingsModal, SettingsModalView } from "../settings-modal.tsx";
import { ChangelogSheet, openChangelog } from "./changelog.tsx";
import { messages } from "./messages.ts";
import type { Layers } from "./model.ts";
import { PiSettingsView } from "./pi-settings.tsx";

const HOME = "/Users/ada";
const info = { version: "0.1.0", piVersion: "1.10.0", agentDir: `${HOME}/.pi/agent`, home: HOME, extensions: [] };

const model = (provider: string, id: string, name: string): ModelInfo => ({
	provider,
	id,
	name,
	reasoning: true,
	images: true,
	contextWindow: 200_000,
	available: true,
	thinkingLevels: ["off", "minimal", "low", "medium", "high"],
	cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
});

const MODELS = [
	model("anthropic", "claude-opus-4-5", "Claude Opus 4.5"),
	model("anthropic", "claude-sonnet-4-5", "Claude Sonnet 4.5"),
	model("openai", "gpt-5.1", "GPT-5.1"),
];

const GLOBAL = {
	steeringMode: "all",
	hideThinkingBlock: true,
	compaction: { reserveTokens: 24000 },
	httpIdleTimeoutMs: 120000,
	modelThinkingLevels: { "anthropic/claude-opus-4-5": "high" },
	"pi-codex-fast": { on: true },
};

const LAYERS: Layers = { global: GLOBAL, project: { compaction: { enabled: false }, treeFilterMode: "no-tools" } };

const BROKEN = "Expected double-quoted property name in JSON at position 64 (line 1 column 65)";

const CHANGELOG = `## [1.10.0] - 2026-12-11

### Added

- Added \`pi.registerPendingNamespace(namespace, ready)\` to declare a tool namespace whose tools are still coming.
- Added GPT-6.3 Astra to the \`openai\` provider.

### Fixed

- Fixed a session's name being lost when it was forked before its first message.

## [1.9.0] - 2026-11-28

### Changed

- Compaction keeps the latest tool results whole.`;

const answers: Answers = {
	"global.info": () => info,
	"global.settings": () => ({ merged: GLOBAL, global: GLOBAL, project: {}, errors: [] }),
	"global.models": () => MODELS,
	"global.changelog": () => ({ markdown: CHANGELOG, unseen: undefined, recorded: true }),
	"global.changelogUnseen": () => ({ unseen: undefined, recorded: true }),
};

/** The section over a session in a trusted folder: each row can hold the project's own value. */
function OverProject() {
	return (
		<PiSettingsView
			project
			session={undefined}
			settings={{
				kind: "ready",
				layers: LAYERS,
				broken: [],
				write: fails(messages.couldntSave("Permission denied.")),
			}}
		/>
	);
}

/** The changelog's sheet, opened as the fixture shows. */
function OpenChangelog() {
	useEffect(openChangelog, []);
	return <ChangelogSheet />;
}

defineFixture({
	id: "settings/pi",
	render: () => (
		<FixtureWorld answers={answers} href="/?settings=pi">
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/pi project",
	render: () => (
		<FixtureWorld answers={answers} href="/?settings=pi">
			<SettingsModalView sections={[{ id: "pi", title: messages.title, icon: TuneIcon, component: OverProject }]} />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/pi broken file",
	render: () => (
		<FixtureWorld
			answers={{
				...answers,
				"global.settings": () => ({
					merged: {},
					global: {},
					project: {},
					errors: [{ scope: "global", path: `${info.agentDir}/settings.json`, why: BROKEN }],
				}),
				"global.setSetting": fails(`Couldn't change the setting. Pi couldn't read settings.json: ${BROKEN}`),
			}}
			href="/?settings=pi"
		>
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/pi loading",
	render: () => (
		<FixtureWorld answers={{ "global.info": () => info }} href="/?settings=pi">
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/pi failed",
	render: () => (
		<FixtureWorld answers={{ ...answers, "global.settings": fails("EACCES") }} href="/?settings=pi">
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/changelog",
	render: () => (
		<FixtureWorld answers={answers}>
			<OpenChangelog />
		</FixtureWorld>
	),
});
