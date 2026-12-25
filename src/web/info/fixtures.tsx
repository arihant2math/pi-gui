// The Session info pane's fixtures: a live session two models answered in, with a branch, a fork's origin, tools,
// extension statuses and startup problems; a session read from its file before its host is up; and the pane while
// the session is still on its way.

import type { SessionSnapshot } from "../../protocol/session.ts";
import { conversationFixtures } from "../conversation/fixtures/index.ts";
import { createConversation } from "../conversation/index.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { session } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { MODELS, PROVIDERS } from "../models/fixture-data.ts";
import { paneView } from "../panes/panes.ts";
import styles from "./fixtures.module.css";
import { Info } from "./info-pane.tsx";

const HOME = "/Users/ann";
const FILE = `${HOME}/.pi/agent/sessions/--Users-ann-code-webshop--/2026-12-19T05-50-24-709Z_s-blog.jsonl`;
const PARENT = `${HOME}/.pi/agent/sessions/s-parser.jsonl`;

/** A fixture's snapshot, as a session of this machine. */
function snapshotOf(id: string): SessionSnapshot {
	const fixture = conversationFixtures.find((each) => each.id === id);
	if (fixture === undefined) throw new Error(`No conversation fixture "${id}"`);
	return { ...fixture.snapshot, sessionId: "s-blog", file: FILE, cwd: `${HOME}/code/webshop` };
}

/** The finished session, with a second model's answers and everything else the pane lists. */
function twoModels(): SessionSnapshot {
	const base = snapshotOf("tools-finished");
	const answers = base.entries.filter((entry) => entry.type === "message" && entry.message.role === "assistant");
	// The same answers once more, as another model's: the session was continued on it.
	const other = answers.slice(0, 2).map((entry, at) => {
		if (entry.type !== "message" || entry.message.role !== "assistant") return entry;
		const message = { ...entry.message, provider: "openai", model: "gpt-6.2-sol", responseModel: undefined };
		return { ...entry, id: `other-${at}`, parentId: base.leafId, message };
	});
	// What the second model used counts in the session's totals, as pi's stats count every entry.
	const stats = structuredClone(base.state.stats);
	for (const entry of other) {
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		const { usage } = entry.message;
		stats.assistantMessages++;
		stats.totalMessages++;
		stats.cost += usage.cost.total;
		stats.tokens.input += usage.input;
		stats.tokens.output += usage.output;
		stats.tokens.cacheRead += usage.cacheRead;
		stats.tokens.cacheWrite += usage.cacheWrite;
		stats.tokens.total += usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
	}
	return {
		...base,
		entries: [...base.entries, ...other],
		state: {
			...base.state,
			stats,
			name: "Syntax highlighting for the blog",
			gitBranch: "blog-highlighting",
			tools: [
				...base.state.tools,
				{ name: "web_search", description: "Search the web", active: false, source: "pi-web-access" },
			],
			ui: {
				...base.state.ui,
				statuses: {
					mcp: { text: "2 servers connected", html: "2 servers connected" },
					kernel: { text: "kernel idle", html: "kernel idle" },
				},
			},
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
	};
}

const sessions = () => [
	session("s-blog", `${HOME}/code/webshop`, 60_000, { file: FILE, parentFile: PARENT }),
	session("s-parser", `${HOME}/code/webshop`, 3_600_000, { file: PARENT, name: "Fix the cart total rounding" }),
];

const answers = {
	"global.info": () => ({
		version: "0.1.0",
		piVersion: "1.10.0",
		agentDir: `${HOME}/.pi/agent`,
		home: HOME,
		extensions: [],
	}),
	"sessions.list": sessions,
	"global.models": () => MODELS,
	"global.providers": () => PROVIDERS,
	"session.cacheWarming": () => ({
		mode: "idle",
		status: {
			state: "scheduled" as const,
			nextWarmAt: Date.now() + 4 * 60_000,
			decision: {
				phase: "idle" as const,
				warmCost: 0.012,
				missCost: 0.31,
				continuationProbability: 0.15,
				expectedSavings: 0.03,
				economicsAvailable: true,
				action: "warm" as const,
			},
		},
	}),
};

function pane(id: string, snapshot: () => SessionSnapshot) {
	defineFixture({
		id: `info/${id}`,
		render: () => (
			<FixtureWorld answers={answers}>
				<div className={styles.pane}>
					<Info session="s-blog" state={createConversation(snapshot())} />
				</div>
			</FixtureWorld>
		),
	});
}

pane("two models", twoModels);
pane("read from its file", () => ({ ...snapshotOf("read-only"), live: false }));

defineFixture({
	id: "info/loading",
	render: () => {
		const View = paneView("info")?.component;
		return (
			<FixtureWorld>{View === undefined ? null : <View session="s-gone" shown target={undefined} />}</FixtureWorld>
		);
	},
});
