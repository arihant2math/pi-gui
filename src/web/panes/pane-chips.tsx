// From Pi Roam (apps/roam/plugins/layout/pane-chips.tsx): no swipe, no ⋯ sheet, no pane headers, no pending panes
// and no unseen dot; the chips' row is absent while the conversation is the only pane; the panes' contents are in
// pane-hosts.tsx.
//
// The pane grid below 48rem of the viewport: one pane at a time under a row of Elanor chips, one per open pane in the
// tree's order, the shown one marked and scrolled into view; a tap on a chip shows its pane, its remove button closes
// it; after the chips, the end of the shown pane's group (a "+" adding a view there). The pane shown is the focused
// one. A pane not shown is unmounted, but one kept mounted (`Pane.keepMounted`): its element stays in the body,
// hidden, so its view keeps its state. The same tree as the split form: a pane opened here shows in its group on a
// wider screen.

import { Chip } from "@earendil-works/elanor-react";
import { type ReactNode, useEffect, useRef } from "react";
import { messages } from "./messages.ts";
import type { PanesById } from "./pane.ts";
import styles from "./pane-chips.module.css";
import { PaneBody } from "./pane-hosts.tsx";
import { groupOf, type PaneGroupId, type PaneId, panesOf } from "./tree.ts";
import type { SessionLayout } from "./use-session-layout.ts";

/** The phone's form of the grid. */
export function PaneChips({
	layout,
	panes,
	mounted,
	elementOf,
	groupEnd,
}: {
	layout: SessionLayout;
	panes: PanesById;
	/** The panes whose content is mounted: the body holds them all. */
	mounted: readonly PaneId[];
	elementOf: (pane: PaneId) => HTMLElement;
	/** What a group shows after its tabs. */
	groupEnd: (group: PaneGroupId) => ReactNode;
}): ReactNode {
	const open = panesOf(layout.tree).flatMap((pane) => panes.get(pane) ?? []);
	const shown = layout.focused;
	const chips = useRef<HTMLDivElement>(null);
	// The chip of the pane shown is scrolled into sight, and it stays in sight as the row gets narrower (a phone turned
	// upright): the observer reports once as it begins, then at each new size of the row.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the pane shown is what moves the row
	useEffect(() => {
		const row = chips.current;
		if (row === null) return;
		const resized = new ResizeObserver(() => {
			row.querySelector("[data-active]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
		});
		resized.observe(row);
		return () => resized.disconnect();
	}, [shown]);
	const group = groupOf(layout.tree, shown)?.paneGroup;
	return (
		<div className={styles.form}>
			{open.length > 1 ? (
				<div className={styles.row}>
					<div aria-label={messages.tabs} className={styles.chips} data-pane-chips="" ref={chips} role="tablist">
						{open.map(({ pane, title, closable }) => (
							<Chip.Root
								className={styles.chip}
								data-active={pane === shown ? "" : undefined}
								data-pane-chip={pane}
								key={pane}
								variant={pane === shown ? "soft" : "outline"}
							>
								<Chip.Label
									render={
										<button
											aria-selected={pane === shown}
											className={styles.tab}
											onClick={() => layout.focus(pane)}
											role="tab"
											type="button"
										/>
									}
								>
									{title}
								</Chip.Label>
								{closable ? (
									<Chip.Remove
										aria-label={messages.close(title)}
										data-pane-close={pane}
										onClick={() => layout.close([pane])}
									/>
								) : null}
							</Chip.Root>
						))}
					</div>
					{group === undefined ? null : <span className={styles.end}>{groupEnd(group)}</span>}
				</div>
			) : null}
			<PaneBody className={styles.body} elementOf={elementOf} held={mounted} onFocus={layout.focus} shown={shown} />
		</div>
	);
}
