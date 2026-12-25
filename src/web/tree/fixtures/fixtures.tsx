// The tree's fixtures, each the whole page over a session with its Tree pane open: trees of every shape (one chain,
// several branches with labels and a summary, several roots, a compacted session, two real sessions' shapes, one of
// thousands of entries, one nested deeper than its rows have columns, none), pi's question on leaving a branch, a
// summary being written, a label being edited, a filter and a search, and the pages of Fork… and Compact context….

import { useEffect } from "react";
import type { SessionEntry, SessionSnapshot } from "../../../protocol/session.ts";
import { App } from "../../app/app.tsx";
import { openMenu } from "../../commands/menu-store.ts";
import { appended, assistant, chain, snapshot, text } from "../../conversation/fixtures/build.ts";
import { conversationFixtures } from "../../conversation/fixtures/index.ts";
import type { Answers, FakeServer } from "../../fixtures/fake-server.ts";
import { defineFixture } from "../../fixtures/fixtures.ts";
import { session as listed } from "../../fixtures/sessions.ts";
import { FixtureWorld } from "../../fixtures/world.tsx";
import { MODELS, PROVIDERS } from "../../models/fixture-data.ts";
import { BASE } from "../../rail/fixtures.tsx";
import { holdOf, type TreeHold } from "../hold.ts";
import { compactPage } from "../pages/compact-page.tsx";
import { forkPage } from "../pages/fork-page.tsx";
import { realBranches } from "./real-branches.ts";
import { realCompactions } from "./real-compactions.ts";
import { oneBranch, severalBranches, severalRoots } from "./sessions.ts";
import { boneId, inflate, longSession, nestedSession } from "./skeleton.ts";

/** What a fixture does once its session shows. */
type Steps = (hold: TreeHold) => unknown;

/** The element `selector` finds, once it is drawn. */
async function drawn(selector: string): Promise<HTMLElement> {
	for (;;) {
		const found = document.querySelector<HTMLElement>(selector);
		if (found !== null) return found;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

/** Presses what `selector` finds, once it is drawn. */
async function press(selector: string): Promise<void> {
	(await drawn(selector)).click();
}

/** Types `text` into the field `selector` finds, as a person does. */
async function type(selector: string, text: string): Promise<void> {
	const field = (await drawn(selector)) as HTMLInputElement;
	Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, text);
	field.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

/** Runs `steps` once the session's conversation shows; the Tree pane is opened first. */
function Drive({ session, steps }: { session: string; steps: Steps | undefined }) {
	useEffect(() => {
		let gone = false;
		const wait = setInterval(() => {
			const hold = holdOf(session);
			if (hold === undefined) return;
			clearInterval(wait);
			if (gone) return;
			hold.panes.open("tree");
			void steps?.(hold);
		}, 50);
		return () => {
			gone = true;
			clearInterval(wait);
		};
	}, [session, steps]);
	return null;
}

const row = (id: string) => `[data-tree-row="${id}"]`;

function tree(
	id: string,
	entries: SessionEntry[],
	options: {
		leafId?: string;
		steps?: Steps;
		settings?: Record<string, unknown>;
		answers?: Answers;
		saved?: boolean;
	} = {},
) {
	const made: SessionSnapshot = snapshot(`tree ${id}`, entries);
	const state: SessionSnapshot = {
		...made,
		leafId: options.leafId ?? made.leafId,
		file: options.saved === false ? undefined : made.file,
	};
	const answers: Answers = {
		...BASE,
		"sessions.list": () => [
			listed(state.sessionId, state.cwd, 60_000, { name: "Totals off by a cent" }),
			listed("s-other", state.cwd, 3_600_000, { name: "Speed up CI" }),
		],
		"sessions.open": () => state,
		"sessions.close": () => null,
		"global.settings": () => ({ merged: options.settings ?? {}, global: {}, project: {}, errors: [] }),
		"global.models": () => MODELS,
		"global.providers": () => PROVIDERS,
		"session.setLabel": () => null,
		"session.abortWork": () => null,
		"session.navigate": () => ({ cancelled: false, aborted: false, editorText: undefined }),
		...options.answers,
	};
	defineFixture({
		id: `tree/${id}`,
		render: () => (
			<FixtureWorld answers={answers} href={`/s/${state.sessionId}`}>
				<App />
				<Drive session={state.sessionId} steps={options.steps} />
			</FixtureWorld>
		),
	});
}

const branched = severalBranches();
const compacted = conversationFixtures.find((fixture) => fixture.id === "compaction")?.snapshot.entries ?? [];

tree("one branch", oneBranch());
tree("several branches", branched.entries);
tree("several roots", severalRoots());
tree("a compaction", compacted);
tree("no entries", []);
tree("a real session with branches", inflate(realBranches), { leafId: boneId(realBranches.length - 1) });
tree("a real session with compactions", inflate(realCompactions));
tree("a very large tree", inflate(longSession(1500)));
tree("a deep tree", inflate(nestedSession(14)));
tree("a deep tree, from an outer branch", inflate(nestedSession(14)), { leafId: boneId(3) });
tree("a deep tree, your messages only", inflate(nestedSession(14)), { settings: { treeFilterMode: "user-only" } });

tree("label times", branched.entries, {
	steps: async () => {
		await press("[data-tree-filter]");
		await press("[data-tree-label-times]");
	},
});
tree("your messages only", branched.entries, { settings: { treeFilterMode: "user-only" } });
tree("everything", branched.entries, { settings: { treeFilterMode: "all" } });
tree("searched", branched.entries, { steps: () => type("[data-tree-search]", "rounding gives") });
tree("nothing found", branched.entries, { steps: () => type("[data-tree-search]", "zzzz") });
tree("folded", branched.entries, {
	steps: () => press(`${row(branched.otherStart)} [data-tree-fold]`),
});
tree("a label being edited", branched.entries, {
	steps: async () => {
		await press(`${row(branched.otherAnswer)} [data-tree-more]`);
		// The item is active before the press, as under a pointer: one the press makes active takes the focus once
		// more, from the label's field, which ends the edit.
		(await drawn('[data-tree-act="label"]')).focus();
		await press('[data-tree-act="label"][data-highlighted]');
	},
});
tree("the row menu", branched.entries, { steps: () => press(`${row(branched.otherMessage)} [data-tree-more]`) });
const long = inflate(longSession(30));
tree("the row menu while the agent writes", long, {
	steps: async ({ server, session, state }) => {
		await press(`${row(boneId(1))} [data-tree-more]`);
		await drawn("[data-tree-act]");
		for (const entry of chain(long, assistant(900, [text("One more look at the totals.")]))) {
			const event = { conversation: "main", seq: state().seq + 1, type: "agent", event: appended(entry) } as const;
			(server as FakeServer).push("session.event", event, session);
		}
	},
});
tree("the summary question", branched.entries, { steps: () => press(row(branched.otherAnswer)) });
tree("the summary question, with instructions", branched.entries, {
	steps: async () => {
		await press(row(branched.otherAnswer));
		await press('[data-tree-answer="instructions"]');
	},
});
tree("summarizing", branched.entries, {
	// The move never ends: the summary is being written for as long as the fixture shows.
	answers: { "session.navigate": () => new Promise(() => {}) },
	steps: async () => {
		await press(row(branched.otherAnswer));
		await press('[data-tree-answer="summarize"]');
	},
});
tree("edit and resend, asked", branched.entries, {
	steps: () => press('[data-transcript-user] [data-message-action="edit"]'),
});
tree("already here", branched.entries, { steps: () => press(row(branched.here)) });
tree("fork picker", branched.entries, { steps: (hold) => openMenu(forkPage(hold)) });
tree("fork picker, not saved", oneBranch().slice(0, 4), { saved: false, steps: (hold) => openMenu(forkPage(hold)) });
tree("compact page", branched.entries, { steps: (hold) => openMenu(compactPage(hold), "Keep the receipts' numbers") });
