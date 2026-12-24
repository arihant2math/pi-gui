// From Pi Roam (apps/roam/plugins/layout/pane-splits.tsx): every pane of the tree is drawn, there are no drops from
// outside, no pane headers and no band in the window's title row; the panes' contents and the focus a press gives are
// in pane-hosts.tsx.
//
// The pane grid from 48rem: the tree's splits side by side or stacked, a divider between each two children.
//
// Every change reaches the layout as an edit by ids (`PaneEdit`), applied to the tree as it is then. A resize drag
// shows live and hands over one edit as it ends, so the layout is stored once per drag and a pane added meanwhile
// stays. A drag under way when the grid unmounts stops there, handing nothing.
//
// Every group has its band, also a group of one pane and a pane alone that can't close, so the grid always names what
// it shows. Which group holds the focused pane shows only on its band, so a lone group has no mark of its own. The
// divider, the preview and the ghost's placement are design tokens over plain elements (not in Elanor).

import { Chip } from "@earendil-works/elanor-react";
import { Fragment, type ReactNode, type PointerEvent as ReactPointerEvent, useEffect, useState } from "react";
import { messages } from "./messages.ts";
import type { PanesById } from "./pane.ts";
import { type DropTarget, dropAt, followDrag, type Ghost, swallowClick } from "./pane-drag.ts";
import { PaneBody } from "./pane-hosts.tsx";
import styles from "./pane-splits.module.css";
import { TabBar } from "./tab-bar.tsx";
import {
	applyPaneEdit,
	groupsOf,
	type PaneEdit,
	type PaneGroup,
	type PaneGroupId,
	type PaneId,
	type PaneNode,
	type PaneSplit,
	pairShare,
	type ResizeEdit,
	splitRange,
	zoomedGroup,
} from "./tree.ts";
import type { SessionLayout } from "./use-session-layout.ts";

/** What the desktop form takes from the grid. */
type SplitsProps = {
	readonly layout: SessionLayout;
	readonly panes: PanesById;
	/** The panes whose content is mounted: each group holds its own. */
	readonly mounted: readonly PaneId[];
	readonly elementOf: (pane: PaneId) => HTMLElement;
	/** What a group shows after its tabs. */
	readonly groupEnd: (group: PaneGroupId) => ReactNode;
};

/** What every node of the grid reads: the form's props and the drag. */
type Shared = SplitsProps & {
	readonly target: DropTarget | undefined;
	readonly startDrag: (pane: PaneId, event: ReactPointerEvent<HTMLElement>) => void;
	/** Shows the divider drag's `edit` applied to the tree (`undefined`: the tree as it is). */
	readonly resizing: (edit: ResizeEdit | undefined) => void;
	/** Follows a drag the grid began (`followDrag`), stopped without a call when the grid unmounts. */
	readonly follow: typeof followDrag;
	/** The zoomed group: drawn alone, the others kept mounted out of sight. */
	readonly zoomed: PaneGroupId | undefined;
};

/** The split form of the grid. */
export function PaneSplits(props: SplitsProps): ReactNode {
	const { layout, panes } = props;
	const [drag, setDrag] = useState<{ readonly target: DropTarget | undefined; readonly ghost: Ghost }>();
	// The divider drag's edit, shown applied to the tree as it is at each render until the drag ends.
	const [resized, setResized] = useState<ResizeEdit>();
	const follow = useFollow();
	const startDrag = (pane: PaneId, event: ReactPointerEvent<HTMLElement>) => {
		if (event.button !== 0) return;
		const title = panes.get(pane)?.title ?? pane;
		const icon = panes.get(pane)?.icon;
		const tab = event.currentTarget;
		let dragged = false;
		// While it is dragged the tab has the page's focus, so Escape ends the drag and reaches nothing else (a
		// composer would stop its run); what had the focus takes it back after.
		let before: Element | null = null;
		follow(
			event,
			(x, y) => {
				if (!dragged) {
					before = document.activeElement;
					tab.focus({ preventScroll: true });
				}
				dragged = true;
				setDrag({ target: dropAt(x, y), ghost: { title, icon, x, y } });
			},
			(at) => {
				setDrag(undefined);
				if (dragged) {
					// A drag moves the arrangement only: the click its release makes on its own tab shows nothing.
					swallowClick(tab);
					tab.blur();
					if (before instanceof HTMLElement) before.focus({ preventScroll: true });
				}
				const target = at === undefined ? undefined : dropAt(at.x, at.y);
				// The tab's group as it is now: the tree may have changed under the drag.
				const from = tab.closest<HTMLElement>("[data-pane-group]")?.dataset.paneGroup;
				const edit = target === undefined ? undefined : dropEdit(pane, from, target);
				if (edit !== undefined) layout.change(edit);
			},
		);
	};
	const tree = resized === undefined ? layout.tree : applyPaneEdit(layout.tree, resized);
	const shared: Shared = {
		...props,
		target: drag?.target,
		startDrag,
		resizing: setResized,
		follow,
		zoomed: zoomedGroup(tree)?.paneGroup,
	};
	return (
		<div className={styles.root} data-dragging={drag === undefined ? undefined : ""}>
			<NodeView node={tree} shared={shared} />
			{drag === undefined ? null : (
				<Chip.Root
					className={styles.ghost}
					data-pane-ghost=""
					style={{ left: drag.ghost.x + 12, top: drag.ghost.y + 12 }}
					variant="soft"
				>
					{drag.ghost.icon === undefined ? null : (
						<Chip.Icon>
							<drag.ghost.icon />
						</Chip.Icon>
					)}
					<Chip.Label>{drag.ghost.title}</Chip.Label>
				</Chip.Root>
			)}
		</div>
	);
}

/**
 * `followDrag` for drags this grid begins: each drag's detach is kept while it runs, and every one still running is
 * detached when the grid unmounts, so a release after that calls nothing.
 */
function useFollow(): typeof followDrag {
	const [running] = useState(() => new Set<() => void>());
	useEffect(
		() => () => {
			for (const detach of running) detach();
			running.clear();
		},
		[running],
	);
	// One function for the grid's life.
	const [follow] = useState(() => {
		const follow: typeof followDrag = (event, moved, ended) => {
			const detach = followDrag(event, moved, (at) => {
				running.delete(detach);
				ended(at);
			});
			running.add(detach);
			return detach;
		};
		return follow;
	});
	return follow;
}

/**
 * The edit dropping `pane` (now in group `from`) on `target` makes: a move into the target's band before its tab, a
 * split of the target's group, or (its middle) a move to the end of another group; none for its own group's middle.
 * The focus stays: a drag changes the arrangement only.
 */
function dropEdit(pane: PaneId, from: string | undefined, target: DropTarget): PaneEdit | undefined {
	const { paneGroup } = target;
	if (target.kind === "tabs") return { kind: "move", pane, paneGroup, before: target.before };
	if (target.edge !== "center") return { kind: "split", pane, paneGroup, edge: target.edge };
	return from === paneGroup ? undefined : { kind: "move", pane, paneGroup, before: null };
}

/** A node of the tree: a split, or a group. */
function NodeView({ node, shared }: { node: PaneNode; shared: Shared }) {
	return node.kind === "group" ? (
		<GroupView group={node} shared={shared} />
	) : (
		<SplitView shared={shared} split={node} />
	);
}

/** A split: its children with their shares, a divider between each two neighbours. */
function SplitView({ split, shared }: { split: PaneSplit; shared: Shared }) {
	const { zoomed } = shared;
	return (
		<div className={styles.split} data-direction={split.direction}>
			{split.children.map((child, index) => {
				// Zoomed: the child holding the zoomed group takes the whole split, the others stay mounted out of sight
				// (their views keep their state) and no divider shows.
				const out = zoomed !== undefined && !groupsOf(child).some((group) => group.paneGroup === zoomed);
				return (
					// A child keeps its identity by its first group while the tree around it changes.
					<Fragment key={groupsOf(child)[0].paneGroup}>
						{index === 0 || zoomed !== undefined ? null : (
							<Divider first={index - 1} shared={shared} split={split} />
						)}
						<div
							className={styles.cell}
							style={
								zoomed === undefined
									? { flexGrow: split.sizes[index] }
									: out
										? { display: "none" }
										: { flexGrow: 1 }
							}
						>
							<NodeView node={child} shared={shared} />
						</div>
					</Fragment>
				);
			})}
		</div>
	);
}

/** How far an arrow key moves a divider: a share of its split's room. */
const KEY_STEP = 0.05;

/**
 * The divider between children `first` and the next of `split`, dragged or stepped with the arrow keys: each hands the
 * layout a resize naming the two children by a group of each.
 */
function Divider({ split, first, shared }: { split: PaneSplit; first: number; shared: Shared }) {
	const row = split.direction === "row";
	const sizes = [split.sizes[first], split.sizes[first + 1]] as const;
	// The range this boundary moves in, announced as the share of the split before it (a pair under twice the minimum
	// moves less).
	const range = splitRange(sizes[0], sizes[1]);
	const edit = (delta: number): ResizeEdit => ({
		kind: "resize",
		direction: split.direction,
		first: groupsOf(split.children[first])[0].paneGroup,
		second: groupsOf(split.children[first + 1])[0].paneGroup,
		share: pairShare(sizes[0], sizes[1], delta),
	});
	const start = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) return;
		event.preventDefault();
		const container = event.currentTarget.parentElement?.getBoundingClientRect();
		if (container === undefined) return;
		const size = row ? container.width : container.height;
		const from = row ? event.clientX : event.clientY;
		// Shown live, applied to the tree at each render; handed to the layout once, as the drag ends (cancelled: the
		// sizes it reached).
		let last: ResizeEdit | undefined;
		shared.follow(
			event,
			(x, y) => {
				last = edit(((row ? x : y) - from) / size);
				shared.resizing(last);
			},
			() => {
				if (last !== undefined) shared.layout.change(last);
				shared.resizing(undefined);
			},
		);
	};
	return (
		// biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter; <hr> takes no focus.
		<div
			aria-disabled={range.fixed ? true : undefined}
			aria-label={messages.resize}
			aria-orientation={row ? "vertical" : "horizontal"}
			aria-valuemax={Math.round(range.max * 100)}
			aria-valuemin={Math.round(range.min * 100)}
			aria-valuenow={Math.round(sizes[0] * 100)}
			className={styles.divider}
			data-direction={split.direction}
			data-pane-divider=""
			onKeyDown={(event) => {
				const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
				if (step === undefined) return;
				event.preventDefault();
				shared.layout.change(edit(step * KEY_STEP));
			}}
			onPointerDown={start}
			role="separator"
			tabIndex={0}
		/>
	);
}

/** A group: its band of tabs, its body holding its panes, the drop's preview while something is dragged over. */
function GroupView({ group, shared }: { group: PaneGroup; shared: Shared }) {
	const { layout, panes } = shared;
	const target = shared.target?.paneGroup === group.paneGroup ? shared.target : undefined;
	const focused = group.tabs.includes(layout.focused);
	return (
		<section
			className={styles.group}
			data-focused={focused ? "" : undefined}
			data-pane-group={group.paneGroup}
			data-zoomed={group.paneGroup === shared.zoomed ? "" : undefined}
		>
			<TabBar
				end={shared.groupEnd(group.paneGroup)}
				focused={focused}
				insertBefore={target?.kind === "tabs" ? target.before : undefined}
				inUse={group.active}
				onClose={layout.close}
				onDrag={shared.startDrag}
				onShow={layout.focus}
				tabs={group.tabs.flatMap((tab) => panes.get(tab) ?? [])}
			/>
			<div className={styles.room}>
				<PaneBody
					className={styles.body}
					elementOf={shared.elementOf}
					held={group.tabs.filter((tab) => shared.mounted.includes(tab))}
					onFocus={layout.focus}
					shown={group.active ?? undefined}
				/>
				{/* Beside the body, not in it: the body scrolls, and what is placed in it scrolls along. */}
				{target?.kind === "body" ? <div className={styles.drop} data-drop={target.edge} /> : null}
			</div>
		</section>
	);
}
