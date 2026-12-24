// The built-in commands' fixtures: every slash command the page registers, as the composer lists them after `/`
// (the registry test reads this one), and the notices a command leaves: where a file went, a link, a problem with
// its detail.

import { useEffect } from "react";
import { slashCommands } from "../conversation/index.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { notify } from "../notices/notices.ts";
import styles from "./fixtures.module.css";

defineFixture({
	id: "builtin/slash commands",
	render: () => (
		<FixtureWorld>
			<dl className={styles.commands}>
				{slashCommands().map((command) => (
					<div data-slash-command={command.name} key={command.name}>
						<dt>
							/{command.name} {command.argumentHint}
						</dt>
						<dd>{command.description}</dd>
					</div>
				))}
			</dl>
		</FixtureWorld>
	),
});

function Notices() {
	useEffect(() => {
		notify("info", "Exported to ~/code/webshop/pi-session-2026-12-19T05-50-24-709Z_s-blog.html", {
			actions: [
				{ label: "Copy path", done: "Copied", run: () => {} },
				{ label: "Open", run: () => Promise.reject(new Error("That file or folder doesn't exist.")) },
			],
		});
		notify("info", "Shared at https://pi.dev/session/#4f2a9c", {
			actions: [
				{ label: "Copy link", done: "Copied", run: () => {} },
				{ label: "Open", href: "https://pi.dev/session/#4f2a9c" },
			],
		});
		notify(
			"error",
			'Failed to load extension "/Users/ann/.pi/agent/extensions/notes.ts": Unexpected token (and 1 more)',
			{
				detail:
					"The model claude-opus-5-5 isn't available any more. Continuing with claude-sonnet-5.\n\nFailed to load extension \"/Users/ann/.pi/agent/extensions/notes.ts\": Unexpected token\nSyntaxError: Unexpected token '}'\n    at compile (node:internal/modules:412:18)",
			},
		);
	}, []);
	return null;
}

defineFixture({
	id: "builtin/notices",
	render: () => (
		<FixtureWorld>
			<Notices />
		</FixtureWorld>
	),
});
