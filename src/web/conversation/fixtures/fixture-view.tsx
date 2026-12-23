// A conversation fixture drawn as a session draws it: the conversation, and beside it the Steps pane once a run's
// line is pressed, over a server that answers what the composer asks and does nothing.

import { type ReactNode, useMemo, useState } from "react";
import { type Answers, fakeServer } from "../../fixtures/fake-server.ts";
import { type Panes, PanesContext } from "../../panes/panes.ts";
import { ServerContext } from "../../transport/server.ts";
import { ConversationView } from "../conversation-view.tsx";
import { applyEvent } from "../model/events.ts";
import { createConversation } from "../model/state.ts";
import { conversationPanes } from "../steps/steps-pane.tsx";
import type { ConversationFixture } from "./fixture.ts";
import styles from "./fixture-view.module.css";

const EMPTY_QUEUE = { steering: [], followUp: [] };

/** What the fixture page's server answers: enough for the composer's pickers and lists, and every send goes nowhere. */
const ANSWERS: Answers = {
	"global.settings": () => ({ merged: {}, global: {}, project: {} }),
	"global.models": () => [
		model("anthropic", "claude-sonnet-4-5", "Claude Sonnet 4.5", 200_000),
		model("anthropic", "claude-opus-4-5", "Claude Opus 4.5", 200_000),
		model("openai", "gpt-5.6-luna", "GPT-5.6 Luna", 400_000),
		model("google", "gemini-3-pro", "Gemini 3 Pro", 1_000_000),
	],
	"fs.find": ({ query }) =>
		["README.md", "package.json", "scripts/", "scripts/build.mjs", "src/", "src/ui/theme.css"]
			.filter((path) => path.includes(query))
			.map((path) => ({ path, folder: path.endsWith("/") })),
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

/** `fixture`'s conversation in the state after its last event. */
export function ConversationFixtureView({ fixture }: { readonly fixture: ConversationFixture }): ReactNode {
	const state = useMemo(
		() => (fixture.events ?? []).reduce(applyEvent, createConversation(fixture.snapshot)),
		[fixture],
	);
	const server = useMemo(() => fakeServer(ANSWERS), []);
	const [steps, setSteps] = useState<string>();
	const panes = useMemo<Panes>(
		() => ({
			open: (kind, target) => (kind === "steps" ? setSteps(target) : undefined),
			close: (kind) => (kind === "steps" ? setSteps(undefined) : undefined),
		}),
		[],
	);
	return (
		<ServerContext value={server}>
			<PanesContext value={panes}>
				<div className={styles.session}>
					<div className={styles.conversation}>
						<ConversationView session={state.sessionId} conversation={state.conversation} state={state} />
					</div>
					{steps === undefined || StepsPane === undefined ? null : (
						<aside className={styles.side}>
							<StepsPane session={state.sessionId} target={steps} />
						</aside>
					)}
				</div>
			</PanesContext>
		</ServerContext>
	);
}
