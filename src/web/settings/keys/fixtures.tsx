// The Keyboard shortcuts section's fixtures: pi's keys over the commands (one rebound to a key a browser keeps, one
// unbound), the same with a session's extension keys, a file that changes while the section shows, one pi couldn't
// read, loading, and failed.

import { KeyboardIcon } from "@earendil-works/elanor-icons-react/keyboard";
import { useEffect } from "react";
import { type Answers, type FakeServer, fails } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { SettingsModal, SettingsModalView } from "../settings-modal.tsx";
import { KeysView } from "./keys-section.tsx";
import { messages } from "./messages.ts";

const HOME = "/Users/ada";
const HREF = "/?settings=keys";
const info = { version: "0.1.0", piVersion: "1.10.0", agentDir: `${HOME}/.pi/agent`, home: HOME, extensions: [] };
const file = { path: `${info.agentDir}/keybindings.json`, short: "~/.pi/agent/keybindings.json" };

/** pi's keys as a `keybindings.json` leaves them: New session on a key a browser keeps, Edit queued messages on none. */
const piKeys: Record<string, string[]> = {
	"app.session.new": ["ctrl+n", "ctrl+shift+n"],
	"app.session.resume": ["ctrl+r"],
	"tui.input.submit": ["enter"],
	"tui.input.newLine": ["shift+enter", "ctrl+j"],
	"app.message.followUp": ["alt+enter"],
	"app.message.dequeue": [],
	"app.interrupt": ["escape"],
};

const answers = (keys: Answers["global.keybindings"]): Answers => ({
	"global.info": () => info,
	"global.keybindings": keys,
	"fs.open": fails("Couldn't open the file. That file or folder doesn't exist."),
});

/** The section over a session whose extensions bound keys. */
function WithExtensions() {
	return (
		<KeysView
			file={file}
			onOpen={async () => {}}
			onRead={() => {}}
			shortcuts={[
				{ key: "ctrl+shift+e", description: "Explain the selection" },
				{ key: "alt+g", description: undefined },
			]}
			state={{ kind: "ready", keys: piKeys, broken: undefined }}
		/>
	);
}

/** Says, a moment after the section shows, that `keybindings.json` changed. */
function ChangesSoon({ server }: { server: FakeServer }) {
	useEffect(() => {
		const timer = setTimeout(() => server.push("global.changed", { what: "keybindings" }), 1500);
		return () => clearTimeout(timer);
	}, [server]);
	return <SettingsModal />;
}

defineFixture({
	id: "settings/keys",
	render: () => (
		<FixtureWorld answers={answers(() => ({ keys: piKeys, error: undefined }))} href={HREF}>
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/keys extensions",
	render: () => (
		<FixtureWorld href={HREF}>
			<SettingsModalView
				sections={[{ id: "keys", title: messages.title, icon: KeyboardIcon, component: WithExtensions }]}
			/>
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/keys changed",
	render: () => {
		let reads = 0;
		const keys = () => ({
			keys: reads++ === 0 ? piKeys : { ...piKeys, "app.message.dequeue": ["alt+up"] },
			error: undefined,
		});
		return (
			<FixtureWorld answers={answers(keys)} href={HREF}>
				{(server) => <ChangesSoon server={server} />}
			</FixtureWorld>
		);
	},
});

defineFixture({
	id: "settings/keys broken file",
	render: () => (
		<FixtureWorld
			answers={answers(() => ({
				keys: {},
				error: "Expected double-quoted property name in JSON at position 36 (line 1 column 37)",
			}))}
			href={HREF}
		>
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/keys loading",
	render: () => (
		<FixtureWorld answers={{ "global.info": () => info }} href={HREF}>
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/keys failed",
	render: () => (
		<FixtureWorld answers={answers(fails("EACCES"))} href={HREF}>
			<SettingsModal />
		</FixtureWorld>
	),
});
