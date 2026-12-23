// The Resources section's fixtures: a folder's resources over the start screen, the same over an open session (the
// system prompt, a reload refused during a run), loading, and failed.

import { Inventory2Icon } from "@earendil-works/elanor-icons-react/inventory-2";
import type { FolderResources, ResourceInfo, ResourceSource } from "../../../protocol/methods.ts";
import { type Answers, fails } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { SettingsModal, SettingsModalView } from "../settings-modal.tsx";
import { messages } from "./messages.ts";
import { ResourcesView } from "./resources.tsx";

const HOME = "/Users/ada";
const FOLDER = `${HOME}/code/atlas`;
const HREF = `/?folder=${encodeURIComponent(FOLDER)}&settings=resources`;
const YOURS: ResourceSource = { from: "person" };
const PROJECT: ResourceSource = { from: "project" };

const file = (kind: ResourceInfo["kind"], path: string, source: ResourceSource | undefined): ResourceInfo => ({
	kind,
	name: path.slice(path.lastIndexOf("/") + 1),
	path,
	description: undefined,
	source,
});

const named = (
	kind: ResourceInfo["kind"],
	name: string,
	path: string | undefined,
	source: ResourceSource,
	description?: string,
): ResourceInfo => ({ kind, name, path, description, source });

const found: FolderResources = {
	resources: [
		file("context", `${HOME}/.pi/agent/AGENTS.md`, YOURS),
		file("context", `${HOME}/code/AGENTS.md`, undefined),
		file("context", `${FOLDER}/AGENTS.md`, PROJECT),
		file("append-system-prompt", `${HOME}/.pi/agent/APPEND_SYSTEM.md`, YOURS),
		named(
			"skill",
			"pdf",
			`${FOLDER}/.pi/skills/pdf/SKILL.md`,
			PROJECT,
			"Read, split, merge and fill PDF files. Use it whenever a .pdf file is named or one is asked for, also for OCR of scanned pages.",
		),
		named(
			"skill",
			"release",
			`${HOME}/.pi/agent/skills/release/SKILL.md`,
			YOURS,
			"Cut a release and write its notes.",
		),
		named("skill", "rex", `${HOME}/.agents/skills/rex/SKILL.md`, YOURS, "Manage Rex sessions, tabs and panes."),
		named(
			"skill",
			"chrome-cdp",
			`${HOME}/.pi/agent/git/github.com/pasky/chrome-cdp-skill/skills/chrome-cdp/SKILL.md`,
			{ from: "package", name: "git:github.com/pasky/chrome-cdp-skill@v1.0.1" },
			"Look at and drive a page open in Chrome.",
		),
		named("prompt", "review", `${HOME}/.pi/agent/prompts/review.md`, YOURS, "Review the code at a path"),
		named("prompt", "changelog", `${FOLDER}/.pi/prompts/changelog.md`, PROJECT, "Write the changelog entry"),
		named("theme", "solarized", `${HOME}/.pi/agent/themes/solarized.json`, YOURS),
		named("extension", "MCP servers", undefined, { from: "builtin", app: "pi" }),
		named("extension", "Kernel", undefined, { from: "builtin", app: "pi-gui" }),
		named("extension", "Subagents", undefined, { from: "builtin", app: "pi-gui" }),
		named("extension", "pi-web-access", `${HOME}/.pi/agent/npm/node_modules/pi-web-access`, YOURS),
	],
	warnings: [
		{
			kind: "skill",
			path: `${HOME}/.pi/agent/skills/pdf/SKILL.md`,
			message: 'name "pdf" collision',
			shadowedBy: `${FOLDER}/.pi/skills/pdf/SKILL.md`,
		},
		{
			kind: "skill",
			path: `${HOME}/.pi/agent/skills/notes/SKILL.md`,
			message: "description is required",
			shadowedBy: undefined,
		},
	],
};

const info = { version: "0.1.0", piVersion: "1.10.0", agentDir: `${HOME}/.pi/agent`, home: HOME, extensions: [] };

const answers = (resources: Answers["global.resources"]): Answers => ({
	"global.info": () => info,
	"global.resources": resources,
});

const SYSTEM_PROMPT = `You are an expert coding assistant operating inside pi, a coding agent harness.

Available tools:
- read: Read file contents
- bash: Execute bash commands

# Project Context

## ${HOME}/.pi/agent/AGENTS.md

Answer briefly. Prefer small changes and say what was left undone.`;

/** The section over a session that is in the middle of a run: Reload is refused. */
function OverSession() {
	return <ResourcesView cwd={FOLDER} onRead={async () => {}} session="s1" state={{ kind: "ready", found }} />;
}

defineFixture({
	id: "settings/resources",
	render: () => (
		<FixtureWorld answers={answers(() => found)} href={HREF}>
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/resources session",
	render: () => (
		<FixtureWorld
			answers={{
				...answers(() => found),
				"session.systemPrompt": () => ({ text: SYSTEM_PROMPT }),
				"session.reload": fails("Wait for the current response to finish before reloading."),
			}}
			href={HREF}
		>
			<SettingsModalView
				sections={[{ id: "resources", title: messages.title, icon: Inventory2Icon, component: OverSession }]}
			/>
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/resources loading",
	render: () => (
		<FixtureWorld answers={{ "global.info": () => info }} href={HREF}>
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/resources failed",
	render: () => (
		<FixtureWorld answers={answers(fails("ENOENT"))} href={HREF}>
			<SettingsModal />
		</FixtureWorld>
	),
});
