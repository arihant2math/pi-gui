// The terminals' fixtures: a terminal over each recorded stream (`recordings.ts`), one that only shows, and the
// Terminals pane beside a stand-in conversation with no terminal, one, several and an ended one, while they are
// listed and when they couldn't be.

import { useEffect, useState } from "react";
import type { PtyInfo } from "../../../protocol/methods.ts";
import { conversationFixtures } from "../../conversation/index.ts";
import { type Answers, type FakeServer, fails } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { usePanes } from "../../panes/panes.ts";
import { SessionPanes } from "../../panes/session-panes.tsx";
import { Terminal } from "../terminal.tsx";
import styles from "./fixtures.module.css";
import { recordedFeed } from "./recorded-feed.ts";
import { colours, ended, fullScreen, progressBar, wideTable } from "./recordings.ts";

/** A terminal over `written`, filling the window. */
function Recorded({ written, readOnly }: { written: string; readOnly?: boolean }) {
	const [feed] = useState(() => recordedFeed(written));
	return (
		<FixtureWorld>
			<div className={styles.window}>
				<Terminal feed={feed} label="Terminal 1" readOnly={readOnly} />
			</div>
		</FixtureWorld>
	);
}

defineFixture({ id: "terminal/colours", render: () => <Recorded written={colours} /> });
defineFixture({ id: "terminal/wide table", render: () => <Recorded written={wideTable} /> });
defineFixture({ id: "terminal/progress bar", render: () => <Recorded written={progressBar} /> });
defineFixture({ id: "terminal/full-screen program", render: () => <Recorded written={fullScreen} /> });
defineFixture({ id: "terminal/read only", render: () => <Recorded readOnly written={colours} /> });

const CWD = "/Users/ann/code/webshop";

/** A session's terminal as the server lists it, with what its shell wrote. */
interface Listed extends PtyInfo {
	written: string;
}

function listed(number: number, written: string, exited?: number): Listed {
	return { id: `pty-${number}`, number, cwd: CWD, exited, written };
}

/** A server that keeps `rows` as a session's terminals: it lists them, opens more, closes them, and echoes keys. */
function ptyAnswers(rows: Listed[], server: { made: FakeServer | undefined }): Answers {
	const sample = conversationFixtures[0];
	if (sample === undefined) throw new Error("the terminals' fixtures need a conversation fixture");
	const info = ({ written: _, ...row }: Listed): PtyInfo => row;
	return {
		"sessions.open": ({ session }) => ({ ...sample.snapshot, sessionId: session, conversation: "main", cwd: CWD }),
		"sessions.close": () => null,
		"pty.list": () => rows.map(info),
		"pty.attach": ({ id }) => {
			const row = rows.find((each) => each.id === id);
			return { data: row?.written ?? "", exited: row?.exited };
		},
		"pty.open": () => {
			const taken = new Set(rows.map((row) => row.number));
			let number = 1;
			while (taken.has(number)) number++;
			const row = listed(number, "$ ");
			rows.push(row);
			return info(row);
		},
		"pty.close": ({ id }) => {
			rows.splice(
				rows.findIndex((row) => row.id === id),
				1,
			);
			return null;
		},
		"pty.write": ({ id, data }) => {
			const echo = data.replaceAll("\r", "\r\n$ ").replaceAll("\x7f", "\b \b");
			server.made?.push("pty.data", { id, data: echo });
			return null;
		},
		"pty.resize": () => null,
	};
}

/** A stand-in for the conversation, which opens the Terminals pane as a person would. */
function Conversation() {
	const panes = usePanes();
	useEffect(() => panes.open("terminal"), [panes]);
	return <p className={styles.conversation}>Run the tests in a terminal.</p>;
}

/** The Terminals pane of a session beside a stand-in conversation, over a server answering `answers`. */
function Pane({
	session,
	answers,
}: {
	session: string;
	answers: (server: { made: FakeServer | undefined }) => Answers;
}) {
	const [world] = useState(() => {
		const server: { made: FakeServer | undefined } = { made: undefined };
		return { answers: answers(server), server };
	});
	return (
		<FixtureWorld answers={world.answers} href={`/s/${encodeURIComponent(session)}`}>
			{(server) => {
				world.server.made = server;
				return (
					<div className={styles.window}>
						<SessionPanes conversation={<Conversation />} session={session} />
					</div>
				);
			}}
		</FixtureWorld>
	);
}

function pane(name: string, rows: () => Listed[], more: Answers = {}) {
	defineFixture({
		id: `terminals/${name}`,
		render: () => (
			<Pane
				answers={(server) => ({ ...ptyAnswers(rows(), server), ...more })}
				session={`fixture terminals ${name}`}
			/>
		),
	});
}

pane("none", () => []);
pane("one", () => [listed(1, colours)]);
pane("several", () => [listed(1, colours), listed(2, ended, 1), listed(3, fullScreen)]);
pane("ended", () => [listed(1, ended, 1)]);
pane("loading", () => [], { "pty.list": undefined });
pane("couldn't list", () => [], { "pty.list": fails("Couldn't list the terminals. The server is shutting down.") });
