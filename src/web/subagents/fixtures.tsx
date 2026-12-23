// The subagents' fixtures: the page over a session with subagents, as the app draws it. The run's line with the
// summary above the composer (working and at rest), the list open, the run in the Steps pane, and the Subagent pane
// in each of its states: loading, unavailable, a failed subagent, a running one, a finished one.

import { useState } from "react";
import type { ConversationId, SessionSnapshot } from "../../protocol/session.ts";
import { App } from "../app/app.tsx";
import { type Answers, fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { session } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { keepLayout } from "../panes/kept-layouts.ts";
import { FRESH_LAYOUT, paneId, withPaneOpen } from "../panes/session-layout.ts";
import type { PaneId } from "../panes/tree.ts";
import { keptLayouts } from "../panes/use-session-layout.ts";
import { BASE } from "../rail/fixtures.tsx";
import { failedSnapshot, finishedSnapshot, mainSnapshot, RUN, runningSnapshot } from "./fixture-data.ts";

/** What a subagent's conversation answers; none: it never answers. */
type Agents = Partial<Record<ConversationId, () => SessionSnapshot>>;

/** The app over `main`, its layout the conversation and `pane` beside it; `then` runs once the page has drawn. */
function Page(props: {
	main: SessionSnapshot;
	pane: PaneId | undefined;
	agents: Agents;
	then: (() => void) | undefined;
}) {
	const { main, pane, agents, then } = props;
	const id = main.sessionId;
	useState(() => {
		const tree = pane === undefined ? FRESH_LAYOUT : withPaneOpen(FRESH_LAYOUT, pane, undefined);
		keptLayouts.write(keepLayout(keptLayouts.read(), id, tree));
		if (then !== undefined) setTimeout(then, 400);
	});
	const answers: Answers = {
		...BASE,
		"sessions.list": () => [session(id, main.cwd, 0, { name: "How the config is loaded" })],
		"sessions.open": () => main,
		"sessions.close": () => null,
		"session.abort": () => ({ steering: [], followUp: [] }),
		"session.snapshot": ({ conversation = "main" }) => {
			const answer = agents[conversation];
			// A conversation with no answer here is on its way for good.
			return answer === undefined ? new Promise<SessionSnapshot>(() => {}) : answer();
		},
	};
	return (
		<FixtureWorld answers={answers} href={`/s/${id}`}>
			<App />
		</FixtureWorld>
	);
}

function fixture(
	name: string,
	going: boolean,
	pane?: PaneId,
	agents: (session: string) => Agents = () => ({}),
	then?: () => void,
) {
	const main = mainSnapshot(`subagents ${name}`, going);
	const own = agents(`subagents ${name}`);
	defineFixture({
		id: `subagents/${name}`,
		render: () => <Page agents={own} main={main} pane={pane} then={then} />,
	});
}

/** A subagent's snapshot as part of the fixture's session. */
function of(name: string, make: (name: string) => SessionSnapshot): () => SessionSnapshot {
	return () => make(name);
}

const subagent = (path: string) => paneId("subagent", path);

fixture("working", true);
fixture("at rest", false);
fixture("list", true, undefined, undefined, () =>
	document.querySelector<HTMLElement>("[data-subagents-summary]")?.click(),
);
fixture("steps, working", true, paneId("steps", RUN));
fixture("steps, at rest", false, paneId("steps", RUN));
fixture("pane loading", true, subagent("c7d8e9f"));
fixture("pane unavailable", false, subagent("0000000"), () => ({
	"agent:0000000": fails("This session has no subagent 0000000."),
}));
fixture("pane failed", false, subagent("e4f5a6b"), (name) => ({ "agent:e4f5a6b": of(name, failedSnapshot) }));
fixture("pane running", true, subagent("c7d8e9f"), (name) => ({ "agent:c7d8e9f": of(name, runningSnapshot) }));
fixture("pane finished", false, subagent("a1b2c3d"), (name) => ({ "agent:a1b2c3d": of(name, finishedSnapshot) }));
