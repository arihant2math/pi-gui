// From Pi Roam (apps/roam/plugins/layout/tab-bar.tsx and pane-band.tsx): one component, no replaceable band, no
// pending tabs, no unseen dot and no band in the window's title row.
//
// A tab group's band from 48rem: Elanor's tabs, one per pane, a group of one pane too, drawn as a code editor's view
// tabs (the look in `tab-bar.module.css`). Each tab is its pane's icon (if it has one), its title and its × (Elanor's
// icon button) where the person may close it; the tab in use is the one the group shows. A press on a tab shows its
// pane and makes it the focus (also a press on the tab in use of a group not focused), the page's focus staying where
// it was, off the tabs, so the arrow keys of a pane command reach the command; a tab is dragged to reorder,
// move or split (its drag begins here), and a tab dropped on the band joins the group at the insertion mark. Closing:
// the ×, a middle click, the tab's context menu, or the band's ⋯ (the same items for the tab in use, reachable by
// keyboard and touch; tab-menu.tsx). Right after the tabs, kept in sight however many there are, the group's end (a
// "+" adding a view, or the views themselves: add-view.tsx). A tab is at least 60 px wide and grows with its title up to its maximum, then cuts it; tabs that
// don't fit scroll, the scroller fading at each edge where a tab is cut (`data-cut`).

import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { IconButton, Tabs } from "@earendil-works/elanor-react";
import {
	Fragment,
	type ReactNode,
	type PointerEvent as ReactPointerEvent,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { keepFocus } from "../kit/keep-focus.ts";
import { ContextMenu } from "../kit/overlays.ts";
import { closeActions } from "./close-actions.ts";
import { messages } from "./messages.ts";
import type { Pane } from "./pane.ts";
import styles from "./tab-bar.module.css";
import { CloseItems, TabMenu } from "./tab-menu.tsx";
import type { PaneId } from "./tree.ts";

/** What a band's tabs do, each by pane. */
type TabActions = {
	/** Its pane shown and focused: a press on a tab, also the tab in use. */
	readonly onShow: (pane: PaneId) => void;
	readonly onClose: (panes: readonly PaneId[]) => void;
	/** A tab's press that may begin its drag; a drag that moved swallows the click its release makes. */
	readonly onDrag: (pane: PaneId, event: ReactPointerEvent<HTMLElement>) => void;
};

/** A group's band (see the file's head). */
export function TabBar({
	tabs,
	inUse,
	focused,
	insertBefore,
	end,
	...actions
}: TabActions & {
	/** The group's panes, in tab order. */
	tabs: readonly Pane[];
	/** The tab the group shows. */
	inUse: PaneId | null;
	/** Whether the grid's focused pane is in this group: only then the tab in use is framed in blue, its title full. */
	focused: boolean;
	/** Where a tab dragged over this band would drop (before that tab; `null`: after the last), shown as a mark. */
	insertBefore: PaneId | null | undefined;
	/** What shows right after the tabs. */
	end: ReactNode;
}): ReactNode {
	const scroller = useRef<HTMLDivElement>(null);
	useCutEdges(scroller);
	// A tab that comes into use out of sight (opened, or shown by a key) is scrolled into sight, and it stays in sight as
	// the band gets narrower: the observer reports once as it begins, then at each new size of the scroller.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the tab in use is what moves the band
	useEffect(() => {
		const element = scroller.current;
		if (element === null) return;
		const resized = new ResizeObserver(() => bringIntoSight(element, "[data-active]"));
		resized.observe(element);
		return () => resized.disconnect();
	}, [inUse]);
	const insert = <span className={styles.insert} data-pane-insert="" />;
	return (
		<div className={styles.band} data-focused={focused ? "" : undefined} data-pane-tabs="">
			<Tabs.Root className={styles.tabs} value={inUse}>
				<div className={styles.scroller} ref={scroller}>
					<Tabs.List aria-label={messages.tabs} className={styles.list}>
						{tabs.map((tab) => (
							<Fragment key={tab.pane}>
								{insertBefore === tab.pane ? insert : null}
								<Tab active={tab.pane === inUse} tab={tab} tabs={tabs} {...actions} />
							</Fragment>
						))}
						{insertBefore === null ? insert : null}
					</Tabs.List>
				</div>
			</Tabs.Root>
			<span className={styles.end} data-pane-group-end="">
				{end}
			</span>
			{inUse === null ? null : (
				<TabMenu
					onClose={actions.onClose}
					onShow={(pane) => {
						// The tab in use, picked again, comes back into sight too.
						bringIntoSight(scroller.current, `[data-pane-tab="${CSS.escape(pane)}"]`);
						actions.onShow(pane);
					}}
					shown={inUse}
					tabs={tabs}
				/>
			)}
		</div>
	);
}

/** One tab, with its context menu where something can close from it. */
function Tab({
	tab,
	tabs,
	active,
	onShow,
	onClose,
	onDrag,
}: TabActions & { tab: Pane; tabs: readonly Pane[]; active: boolean }) {
	const { pane, icon: Icon } = tab;
	const mark = { className: styles.tab, "data-active": active ? "" : undefined, "data-pane-tab": pane };
	const parts = (
		<>
			{/* A press, not Tabs' value change: a press on the tab in use still makes its pane the focus. */}
			<Tabs.Tab
				className={styles.tabButton}
				onAuxClick={(event) => {
					if (event.button === MIDDLE && tab.closable) onClose([pane]);
				}}
				onClick={() => onShow(pane)}
				onMouseDown={keepFocus}
				onPointerDown={(event) => onDrag(pane, event)}
				value={pane}
			>
				{Icon === undefined ? null : (
					<span aria-hidden="true" className={styles.icon}>
						<Icon />
					</span>
				)}
				<span className={styles.title}>{tab.title}</span>
			</Tabs.Tab>
			{tab.closable ? (
				<IconButton
					aria-label={messages.close(tab.title)}
					className={styles.close}
					data-pane-close={pane}
					onClick={() => onClose([pane])}
				>
					<CloseIcon />
				</IconButton>
			) : null}
		</>
	);
	if (closeActions(tabs, pane).length === 0) return <span {...mark}>{parts}</span>;
	return (
		<ContextMenu.Root>
			<ContextMenu.Trigger render={<span {...mark} />}>{parts}</ContextMenu.Trigger>
			<ContextMenu.Portal>
				<ContextMenu.Positioner>
					<ContextMenu.Popup data-pane-menu={pane}>
						<CloseItems onClose={onClose} pane={pane} tabs={tabs} />
					</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
		</ContextMenu.Root>
	);
}

/** The middle mouse button. */
const MIDDLE = 1;

/**
 * Scrolls the tab `selector` names into sight, clear of the fade at each edge (a bit of the next tab shows there). In a
 * band too narrow for that, the tab stands in the middle; one wider than the band shows its start, its icon and title.
 */
function bringIntoSight(scroller: HTMLElement | null, selector: string): void {
	const tab = scroller?.querySelector<HTMLElement>(selector);
	if (!scroller || !tab) return;
	const room = (scroller.clientWidth - tab.offsetWidth) / 2;
	tab.style.scrollMarginInline = `clamp(0px, ${room}px, var(--semantic-dimension-size-scroll-area-fade))`;
	tab.scrollIntoView({ block: "nearest", inline: room < 0 ? "start" : "nearest" });
}

/**
 * Marks on `scroller` the edges where a tab is cut (`data-cut`: `left`, `right` or both),
 * following its scroll and the sizes of it and its tabs' list; no render, the attribute alone. Before the first paint.
 */
function useCutEdges(scroller: { readonly current: HTMLElement | null }): void {
	useLayoutEffect(() => {
		const element = scroller.current;
		if (element === null) return;
		const list = element.firstElementChild;
		if (list === null) return;
		const mark = () => {
			// WebKit rounds scrollWidth and clientWidth separately at fractional zoom. Compare the rendered
			// edges and allow a pixel for rounding at the end of a scroll.
			const viewport = element.getBoundingClientRect();
			const tabs = list.getBoundingClientRect();
			const left = tabs.left < viewport.left - 1;
			const right = tabs.right > viewport.right + 1;
			const cut = left ? (right ? "left right" : "left") : right ? "right" : null;
			if (element.getAttribute("data-cut") === cut) return;
			if (cut === null) element.removeAttribute("data-cut");
			else element.setAttribute("data-cut", cut);
		};
		const resized = new ResizeObserver(mark);
		resized.observe(element);
		resized.observe(list);
		element.addEventListener("scroll", mark, { passive: true });
		mark();
		return () => {
			resized.disconnect();
			element.removeEventListener("scroll", mark);
		};
	}, [scroller]);
}
