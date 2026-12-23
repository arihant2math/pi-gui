// The pane grid's fixtures: a session's grid over a few layouts, with stand-ins for the conversation and the views.

import { DescriptionIcon } from "@earendil-works/elanor-icons-react/description";
import { DifferenceIcon } from "@earendil-works/elanor-icons-react/difference";
import { FolderIcon } from "@earendil-works/elanor-icons-react/folder";
import { useState } from "react";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import styles from "./fixtures.module.css";
import { keepLayout } from "./kept-layouts.ts";
import { definePane, type PaneProps } from "./panes.ts";
import { FRESH_LAYOUT, paneId, withPaneOpen } from "./session-layout.ts";
import { SessionPanes } from "./session-panes.tsx";
import { applyPaneEdit, groupOf, type PaneNode } from "./tree.ts";
import { keptLayouts } from "./use-session-layout.ts";

const FILES = paneId("fixture-files", undefined);
const CHANGES = paneId("fixture-changes", undefined);

/** A stand-in view: its lines, one under the other. */
function lines(...texts: string[]) {
	return function Lines(_: PaneProps) {
		return (
			<ul className={styles.lines}>
				{texts.map((text) => (
					<li key={text}>{text}</li>
				))}
			</ul>
		);
	};
}

definePane({
	kind: "fixture-files",
	title: "Files",
	icon: FolderIcon,
	component: lines("src/parser.ts", "src/tokens.ts", "test/parser.test.ts", "package.json"),
});
definePane({
	kind: "fixture-changes",
	title: "Changes",
	icon: DifferenceIcon,
	component: lines("src/parser.ts, 4 lines added, 1 removed", "test/parser.test.ts, 12 lines added"),
});
definePane({
	kind: "fixture-notes",
	title: "Notes",
	icon: DescriptionIcon,
	keepMounted: true,
	component: lines("The loop in readTokens stops one index early.", "The last token of a file is never read."),
});

/** A stand-in for the conversation: a few lines over the place of the composer. */
function Conversation() {
	return (
		<div className={styles.conversation}>
			<div className={styles.transcript}>
				<p>Why does the parser drop the last token?</p>
				<p>The loop in readTokens stops one index early, so the last token of a file is never read.</p>
				<p>Fix it and add a test.</p>
			</div>
			<div className={styles.composer}>Message</div>
		</div>
	);
}

/** The grid of a session whose layout is `tree`: each showing starts from it, whatever was done to it before. */
function Grid({ session, tree }: { session: string; tree: PaneNode }) {
	useState(() => keptLayouts.write(keepLayout(keptLayouts.read(), session, tree)));
	return (
		<FixtureWorld href={`/s/${encodeURIComponent(session)}`}>
			<div className={styles.window}>
				<SessionPanes conversation={<Conversation />} session={session} />
			</div>
		</FixtureWorld>
	);
}

const twoPanes = withPaneOpen(withPaneOpen(FRESH_LAYOUT, FILES, undefined), CHANGES, undefined);
const beside = groupOf(twoPanes, CHANGES);

defineFixture({ id: "panes/chat only", render: () => <Grid session="fixture chat only" tree={FRESH_LAYOUT} /> });
defineFixture({ id: "panes/two panes", render: () => <Grid session="fixture two panes" tree={twoPanes} /> });
defineFixture({
	id: "panes/three groups",
	render: () => (
		<Grid
			session="fixture three groups"
			tree={
				beside === undefined
					? twoPanes
					: applyPaneEdit(twoPanes, { kind: "split", pane: CHANGES, paneGroup: beside.paneGroup, edge: "bottom" })
			}
		/>
	),
});
defineFixture({
	id: "panes/unknown view",
	render: () => (
		<Grid
			session="fixture unknown view"
			tree={withPaneOpen(FRESH_LAYOUT, paneId("fixture-gone", undefined), undefined)}
		/>
	),
});
