// The rail's fixtures: each of its states, drawn in the page's frame so the sidebar, the collapsed rail and a phone's
// drawer are all at hand (narrow the window; press ☰).

import type { SessionSummary } from "../../protocol/methods.ts";
import { App } from "../app/app.tsx";
import { type Answers, fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { fewProjects, longNames, manySessions } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";

/** What every fixture's server knows besides its sessions. */
export const BASE: Answers = {
	"global.info": () => ({
		version: "0.1.0",
		piVersion: "1.10.0",
		agentDir: "/Users/ann/.pi/agent",
		home: "/Users/ann",
		extensions: [],
	}),
	"global.keybindings": () => ({}),
	"fs.recentFolders": () => [
		"/Users/ann/code/webshop",
		"/Users/ann/notes",
		"/Users/ann/code/app",
		"/Users/ann/work/app",
	],
	"fs.folders": ({ path }) => ({
		path,
		parent: path === "/" ? undefined : path.slice(0, path.lastIndexOf("/")) || "/",
		folders: ["code", "notes", "work", "Documents", "Downloads"],
	}),
	"sessions.rename": () => null,
	"sessions.delete": fails("The session's file is in use by another pi."),
	"sessions.search": ({ query }) =>
		fewProjects()
			.filter((each) => `${each.name} ${each.firstMessage}`.toLowerCase().includes(query.toLowerCase()))
			.map((each) => ({ session: each, excerpt: "…the total is rounded before the discount is applied, so…" })),
};

function rail(id: string, sessions: Answers["sessions.list"], href = "/") {
	defineFixture({
		id: `rail/${id}`,
		render: () => (
			<FixtureWorld answers={{ ...BASE, "sessions.list": sessions }} href={href}>
				<App />
			</FixtureWorld>
		),
	});
}

const list = (sessions: SessionSummary[]) => () => sessions;

rail("loading", undefined);
rail("empty", list([]));
rail("few projects", list(fewProjects()), "/s/s-checkout");
rail("many projects", list(manySessions()));
rail("long names", list(longNames()), "/s/l-2");
rail("failed load", fails("The session folder couldn't be read."));
