// The side chat's fixtures: the pane beside a session whose main conversation is at work, with nothing said yet, a
// thread, an answer being written, a thread that doesn't read the main conversation, while it loads, and without its
// host.

import type { AssistantMessage } from "@earendil-works/pi-ai";
import { useEffect, useState } from "react";
import type { SessionEntry, SessionSnapshot, SideChatState } from "../../protocol/session.ts";
import { conversationFixtures } from "../conversation/fixtures/index.ts";
import { applyEvent, ConversationView, createConversation } from "../conversation/index.ts";
import type { Answers, FakeServer } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { keepLayout } from "../panes/kept-layouts.ts";
import { FRESH_LAYOUT, paneId, withPaneOpen } from "../panes/session-layout.ts";
import { SessionPanes } from "../panes/session-panes.tsx";
import { keptLayouts } from "../panes/use-session-layout.ts";
import { useConversation, useOpenSession } from "../stores/open-sessions.ts";
import styles from "./fixtures.module.css";

/** The main conversation the side chat stands beside: a run going on. */
const MAIN = conversationFixtures.find((fixture) => fixture.id === "run-going");
if (MAIN === undefined) throw new Error("the side chat's fixtures need the conversation's run-going fixture");
const main = (MAIN.events ?? []).reduce(applyEvent, createConversation(MAIN.snapshot));

const ASKED = Date.now() - 40_000;

function answer(text: string, thinking?: string): AssistantMessage {
	return {
		role: "assistant",
		content: [...(thinking === undefined ? [] : [{ type: "thinking" as const, thinking }]), { type: "text", text }],
		provider: "anthropic",
		model: "claude-opus-5-5",
		api: "anthropic-messages",
		usage: {
			input: 12,
			output: 180,
			cacheRead: 41_000,
			cacheWrite: 600,
			totalTokens: 41_792,
			cost: { input: 0, output: 0.004, cacheRead: 0.008, cacheWrite: 0.003, total: 0.015 },
		},
		stopReason: "stop",
		timestamp: ASKED + 4_000,
	};
}

/** A thread's entries: questions and answers in turn, one after another. */
function thread(...texts: string[]): SessionEntry[] {
	return texts.map((text, at) => ({
		type: "message",
		id: `side-${at}`,
		parentId: at === 0 ? null : `side-${at - 1}`,
		timestamp: new Date(ASKED + at * 4_000).toISOString(),
		message:
			at % 2 === 0
				? { role: "user", content: [{ type: "text", text }], timestamp: ASKED + at * 4_000 }
				: answer(text),
	}));
}

const QUESTION = "Why is it looking at the rounding code?";
const ANSWER =
	"The cart's total was off by a cent in the failing test. Pi found two places in `src/cart` that round on their own, `totals.ts` with `toFixed` and `discounts.ts` with `Math.round`, and is checking which one the checkout uses.";

/** What a side chat's snapshot says beyond its entries. */
interface Shown {
	entries?: SessionEntry[];
	side?: Partial<SideChatState>;
	streaming?: AssistantMessage;
}

function sideSnapshot(session: string, { entries = [], side, streaming }: Shown): SessionSnapshot {
	const running = streaming !== undefined;
	return {
		...MAIN!.snapshot,
		sessionId: session,
		conversation: "side",
		file: undefined,
		header: undefined,
		entries,
		leafId: entries.at(-1)?.id ?? null,
		state: {
			...main.session,
			activity: { ...main.session.activity, running },
			queue: { steering: [], followUp: [] },
			side: { mode: "contextual", busy: running, ...side },
		},
		streaming,
		toolCalls: [],
		requests: [],
		seq: 0,
	};
}

/** The session's main conversation, as its screen draws it. */
function Main({ session }: { session: string }) {
	// The session's screen opens it; here the conversation does, which a phone shows without the side chat.
	useOpenSession(session);
	const state = useConversation(session, "main");
	return state === undefined ? null : <ConversationView conversation="main" session={session} state={state} />;
}

/** A session with its side chat open, over a server answering `answers`; `stopped`: its host is gone. */
function Pane({ session, answers, stopped }: { session: string; answers: Answers; stopped: boolean }) {
	const [all] = useState<Answers>(() => {
		keptLayouts.write(
			keepLayout(keptLayouts.read(), session, withPaneOpen(FRESH_LAYOUT, paneId("side", undefined), undefined)),
		);
		return {
			"sessions.open": () => ({
				...MAIN!.snapshot,
				sessionId: session,
				entries: [...main.entries],
				state: main.session,
			}),
			"sessions.close": () => null,
			"global.settings": () => ({ merged: {}, global: {}, project: {}, errors: [] }),
			"global.models": () => [],
			"session.prompt": () => ({ disposition: "queued" }),
			"session.sideReset": () => null,
			"session.sideHandoff": () => null,
			...answers,
		};
	});
	return (
		<FixtureWorld answers={all} href={`/s/${encodeURIComponent(session)}`}>
			{(server) => (
				<div className={styles.window}>
					{stopped ? <Stopped server={server} session={session} /> : null}
					<SessionPanes conversation={<Main session={session} />} session={session} />
				</div>
			)}
		</FixtureWorld>
	);
}

/** Says, once the session opened, that its host is gone. */
function Stopped({ server, session }: { server: FakeServer; session: string }) {
	useEffect(() => {
		const timer = setTimeout(() => server.push("session.closed", { error: undefined }, session), 200);
		return () => clearTimeout(timer);
	}, [server, session]);
	return null;
}

function pane(name: string, shown: Shown | undefined, stopped = false) {
	const session = `fixture side ${name}`;
	defineFixture({
		id: `side chat/${name}`,
		render: () => (
			<Pane
				answers={{ "session.snapshot": shown === undefined ? undefined : () => sideSnapshot(session, shown) }}
				session={session}
				stopped={stopped}
			/>
		),
	});
}

pane("nothing said", {});
pane("thread", {
	entries: thread(
		QUESTION,
		ANSWER,
		"Which one does it use?",
		"`totals.ts`: `checkout.ts` imports `cartTotal` from it.",
	),
});
pane("answering", { entries: thread(QUESTION), streaming: { ...answer(ANSWER.slice(0, 120)), timestamp: Date.now() } });
pane("apart from the main conversation", {
	entries: thread("What's a good name for a rounding helper?", "`roundToCents` says what it does and where it stops."),
	side: { mode: "tangent" },
});
pane("apart, nothing said", { side: { mode: "tangent" } });
pane("loading", undefined);
pane("without its host", undefined, true);
