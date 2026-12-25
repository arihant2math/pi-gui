// The frame's fixtures: the page over a session (its panes, a request from its agent, a host that stopped, an open
// that failed, problems as it started), an address with nothing at it, and the connection's states.

import type { SessionSnapshot } from "../../protocol/session.ts";
import { conversationFixtures } from "../conversation/fixtures/index.ts";
import { type Answers, type FakeServer, fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { fewProjects, session } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { BASE } from "../rail/fixtures.tsx";
import { App } from "./app.tsx";

const ID = "s-checkout";

/** The conversation the session shows: the conversation area's first named state. */
function snapshot(): SessionSnapshot {
	const sample = conversationFixtures[0];
	if (sample === undefined) throw new Error("the frame's fixtures need a conversation fixture");
	return { ...sample.snapshot, sessionId: ID, conversation: "main" };
}

const answers: Answers = {
	...BASE,
	"sessions.list": () => [...fewProjects(), session("s-new", "/Users/ann/code/webshop", 0)],
	"sessions.open": snapshot,
	"sessions.close": () => null,
	"session.uiRespond": () => null,
};

function frame(id: string, more: Answers, then?: (server: FakeServer) => void, href = `/s/${ID}`) {
	defineFixture({
		id: `frame/${id}`,
		render: () => (
			<FixtureWorld answers={{ ...answers, ...more }} href={href}>
				{(server) => {
					if (then !== undefined) setTimeout(() => then(server), 200);
					return <App />;
				}}
			</FixtureWorld>
		),
	});
}

frame("session", {});

/** The session's agent asks whether it may run a command. */
function ask(server: FakeServer): void {
	server.push(
		"session.event",
		{
			conversation: "main",
			seq: 1_000_000,
			type: "ui_request",
			request: {
				id: "r1",
				timeoutAt: undefined,
				kind: "confirm",
				title: "Allow rm -rf build/?",
				message: "The command deletes 214 files under ~/code/webshop/build.",
			},
		},
		ID,
	);
}

frame("session, a request waits", {}, ask);
// Told by an event on the window, from a test that has something else open by then.
defineFixture({
	id: "frame/session, a request comes when told",
	render: () => (
		<FixtureWorld answers={answers} href={`/s/${ID}`}>
			{(server) => {
				window.addEventListener("fixture-ask", () => ask(server));
				return <App />;
			}}
		</FixtureWorld>
	),
});
frame("session, its host stopped", {}, (server) =>
	server.push("session.closed", { error: "The session's process ended (exit code 1)." }, ID),
);
frame("session, closed in another window", {}, (server) => server.push("session.closed", { error: undefined }, ID));
frame("session, deleted in another window", {}, (server) => {
	server.push("session.closed", { error: undefined }, ID);
	server.push("sessions.changed", { upserts: [], removed: [ID] });
});
frame("session, a notice", {}, (server) =>
	server.push(
		"session.event",
		{
			conversation: "main",
			seq: 1_000_000,
			type: "notify",
			level: "warning",
			message: "The project isn't trusted: its extensions didn't load.",
		},
		ID,
	),
);
frame("session, startup problems", {}, (server) =>
	server.push(
		"session.event",
		{
			conversation: "main",
			seq: 1_000_000,
			type: "state",
			cleared: [],
			patch: {
				diagnostics: [
					{
						level: "warning",
						message: "The model claude-opus-5-5 isn't available any more. Continuing with claude-sonnet-5.",
						detail: undefined,
						at: 1,
					},
					{
						level: "error",
						message: 'Failed to load extension "/Users/ann/.pi/agent/extensions/notes.ts": Unexpected token',
						detail: "SyntaxError: Unexpected token '}'\n    at compile (node:internal/modules:412:18)",
						at: 1,
					},
				],
			},
		},
		ID,
	),
);
frame("session couldn't open", { "sessions.open": fails("The session's file couldn't be read.") });
frame("session loading", { "sessions.open": undefined });
frame("nothing at this address", {}, undefined, "/nowhere");

const CONNECTIONS = { connecting: "connecting", waiting: "offline", refused: "server restarted" } as const;

for (const state of ["connecting", "waiting", "refused"] as const)
	defineFixture({
		id: `frame/${CONNECTIONS[state]}`,
		render: () => (
			<FixtureWorld answers={answers} connection={state} href={`/s/${ID}`}>
				<App />
			</FixtureWorld>
		),
	});
