// A conversation fixture drawn as a session draws it: the conversation, and beside it the Steps pane once a run's
// line is pressed, over a server that answers what the composer asks and does nothing.

import { type ReactNode, useMemo, useState } from "react";
import type { Answers } from "../../fixtures/fake-server.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { type Panes, PanesContext } from "../../panes/panes.ts";
import { useOpenSession } from "../../stores/open-sessions.ts";
import { ConversationView } from "../conversation-view.tsx";
import { applyEvent } from "../model/events.ts";
import { createConversation } from "../model/state.ts";
import { conversationPanes } from "../steps/steps-pane.tsx";
import { MODEL, OTHER_MODEL } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";
import styles from "./fixture-view.module.css";

const EMPTY_QUEUE = { steering: [], followUp: [] };

/** What the fixture page's server answers: enough for the composer's pickers and lists, and every send goes nowhere. */
const ANSWERS: Answers = {
	"global.settings": () => ({ merged: {}, global: {}, project: {}, errors: [] }),
	"global.models": () => [
		model(MODEL.provider, MODEL.id, MODEL.name, MODEL.contextWindow),
		model(OTHER_MODEL.provider, OTHER_MODEL.id, OTHER_MODEL.name, OTHER_MODEL.contextWindow),
		model("anthropic", "claude-sonnet-4-5", "Claude Sonnet 4.5", 200_000),
		model("anthropic", "claude-opus-4-5", "Claude Opus 4.5", 200_000),
		model("openai", "gpt-5.6-luna", "GPT-5.6 Luna", 400_000),
		model("google", "gemini-3-pro", "Gemini 3 Pro", 1_000_000),
	],
	"global.providers": () => [],
	"fs.find": ({ query }) =>
		["README.md", "package.json", "scripts/", "scripts/build.mjs", "src/", "src/ui/theme.css"]
			.filter((path) => path.includes(query))
			.map((path) => ({ path: path.replace(/\/$/, ""), folder: path.endsWith("/") })),
	"session.prompt": () => ({ disposition: "queued" }),
	"session.abort": () => EMPTY_QUEUE,
	"session.clearQueue": () => EMPTY_QUEUE,
	"session.removeQueued": ({ text }) => ({ text }),
	"session.bash": () => ({ exitCode: 0, cancelled: false }),
	"session.completeCommand": () => [],
	"session.setModel": () => null,
	"session.setThinkingLevel": () => null,
	"session.abortWork": () => null,
	"session.abortBash": () => null,
};

function model(provider: string, id: string, name: string, contextWindow: number) {
	return {
		provider,
		id,
		name,
		reasoning: true,
		images: true,
		contextWindow,
		available: true,
		thinkingLevels: ["off", "low", "medium", "high"] as const satisfies string[],
		cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
	};
}

const [StepsPane] = conversationPanes.map((view) => view.component);

/** Keeps the fixture's session among the page's open ones, where features read what a conversation's view isn't given. */
function Opened({ session }: { readonly session: string }) {
	useOpenSession(session);
	return null;
}

/** `fixture`'s conversation in the state after its last event. */
export function ConversationFixtureView({ fixture }: { readonly fixture: ConversationFixture }): ReactNode {
	const state = useMemo(
		() => (fixture.events ?? []).reduce(applyEvent, createConversation(fixture.snapshot)),
		[fixture],
	);
	const answers = useMemo<Answers>(() => {
		const merged = fixture.settings ?? {};
		return {
			...ANSWERS,
			"global.settings": () => ({ merged, global: merged, project: {}, errors: [] }),
			"sessions.open": () => fixture.snapshot,
			"sessions.close": () => null,
		};
	}, [fixture]);
	const [steps, setSteps] = useState<string>();
	const panes = useMemo<Panes>(
		() => ({
			open: (kind, target) => (kind === "steps" ? setSteps(target) : undefined),
			close: (kind) => (kind === "steps" ? setSteps(undefined) : undefined),
		}),
		[],
	);
	return (
		<FixtureWorld answers={answers}>
			<PanesContext value={panes}>
				<Opened session={state.sessionId} />
				<div className={styles.session}>
					<div className={styles.conversation}>
						<ConversationView session={state.sessionId} conversation={state.conversation} state={state} />
					</div>
					{steps === undefined || StepsPane === undefined ? null : (
						<aside className={styles.side}>
							<StepsPane session={state.sessionId} shown target={steps} />
						</aside>
					)}
				</div>
			</PanesContext>
		</FixtureWorld>
	);
}
