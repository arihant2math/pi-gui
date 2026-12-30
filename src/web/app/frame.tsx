// From Pi Roam (apps/roam/plugins/coding/app-frame.tsx): the drawer's open state is local, there is no edge swipe,
// and the title row is this frame's own.
//
// The page's frame: keeps the main area mounted across desktop and phone layouts. On a desktop the rail is a sidebar
// that can be resized and collapsed (collapsed, it stays mounted and only hidden, so its folds and scroll position
// wait for its return); on a phone it is a drawer behind ☰. While the rail is out of view the title row names the
// screen; with the rail showing, its selected row does. At the row's end stand the tools of the screen shown
// (`TitleTools`), over everything the screen shows.

import { MenuIcon } from "@earendil-works/elanor-icons-react/menu";
import { IconButton, Sidebar } from "@earendil-works/elanor-react";
import { type CSSProperties, createContext, type ReactNode, use, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { OpenMenu } from "../commands/menu.tsx";
import { openMenu } from "../commands/menu-store.ts";
import { Drawer } from "../kit/overlays.ts";
import { stored, useStored } from "../kit/stored.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { ConnectionStatus, ServerRestarted } from "./connection.tsx";
import styles from "./frame.module.css";
import { messages } from "./messages.ts";
import { useRailWidth } from "./rail-width.ts";
import { usePlace } from "./router.ts";

/** How the rail shows: a desktop's sidebar, expanded or collapsed, or a phone's drawer. */
export type RailForm = "sidebar" | "collapsed" | "drawer";

/** Whether the person collapsed the desktop's sidebar, on this device. */
const collapsedStore = stored("pi-gui.rail-collapsed", false, (raw) => (typeof raw === "boolean" ? raw : undefined));

/** Show or hide the sidebar: collapses or expands it on a desktop, opens or closes the drawer on a phone. */
export const ToggleRail = defineCommand({ id: "toggle-rail", title: messages.toggleRail });

/** The end of the title row of the frame around; outside a frame, none. */
const ToolsContext = createContext<HTMLElement | null>(null);

/** Draws the tools of the screen shown at the end of the frame's title row; outside a frame, nothing. */
export function TitleTools({ children }: { children: ReactNode }): ReactNode {
	const row = use(ToolsContext);
	return row === null ? null : createPortal(children, row);
}

/** The frame: the rail and the main area by the viewport. */
export function AppFrame({
	rail,
	compact,
	foot,
	title,
	children,
}: {
	/** The rail's list, the same in the sidebar and the drawer. */
	rail: ReactNode;
	/** What the collapsed sidebar shows at its top in the rail's place. */
	compact: ReactNode;
	/** The rail's foot, given the form it stands in. */
	foot: (form: RailForm) => ReactNode;
	/** The screen's name, shown in the title row while the rail is out of view. */
	title: string | undefined;
	children: ReactNode;
}) {
	const narrow = useNarrowViewport();
	const [collapsed, setCollapsed] = useStored(collapsedStore);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const railOpen = useRef<HTMLButtonElement>(null);
	const [tools, setTools] = useState<HTMLElement | null>(null);
	const place = usePlace();
	// Going somewhere from the drawer closes it; widened past the phone's form, it closes too.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the place is what closes it
	useEffect(() => setDrawerOpen(false), [place, narrow]);
	useCommand(ToggleRail, () => (narrow ? setDrawerOpen(!drawerOpen) : setCollapsed(!collapsed)));
	// The menu opened from the drawer is the menu of the screen behind it, as if opened from ☰: the drawer closes at once
	// (its popup no longer counts for the menu's commands), and ☰ has the focus, for the menu to give back.
	const openMenuBehind = () => {
		flushSync(() => setDrawerOpen(false));
		railOpen.current?.focus();
		openMenu();
	};
	const hidden = narrow || collapsed;
	// One tree for both forms, the main area at the same place in it: a viewport crossing the phone's width keeps what
	// the main area shows mounted.
	return (
		<div className={styles.frame} data-frame={narrow ? "phone" : "desktop"}>
			{narrow ? null : (
				<DesktopSidebar
					collapsed={collapsed}
					compact={compact}
					foot={foot}
					rail={rail}
					setCollapsed={setCollapsed}
				/>
			)}
			<main className={styles.main} data-narrow={narrow ? "" : undefined} data-rail-hidden={hidden ? "" : undefined}>
				<div className={styles.titleRow} data-title-row="">
					{narrow ? (
						<IconButton
							aria-label={messages.openRail}
							className={styles.railOpen}
							data-rail-open=""
							hierarchy="tertiary"
							onClick={() => setDrawerOpen(true)}
							ref={railOpen}
						>
							<MenuIcon />
						</IconButton>
					) : null}
					{hidden && title !== undefined ? <span className={styles.title}>{title}</span> : null}
					<div className={styles.tools} ref={setTools} />
					<ConnectionStatus />
				</div>
				<ServerRestarted />
				<div className={styles.screen}>
					<ToolsContext value={tools}>{children}</ToolsContext>
				</div>
			</main>
			{narrow ? (
				<Drawer.Root onOpenChange={setDrawerOpen} open={drawerOpen} swipeDirection="left">
					<Drawer.Portal keepMounted>
						<Drawer.Backdrop />
						<Drawer.Viewport>
							<Drawer.Popup className={styles.drawer} data-rail-drawer="">
								<DrawerMenu open={openMenuBehind} />
								<Drawer.Title className={styles.drawerTitle}>{messages.rail}</Drawer.Title>
								<div className={styles.railScroll}>{rail}</div>
								{foot("drawer")}
							</Drawer.Popup>
						</Drawer.Viewport>
					</Drawer.Portal>
				</Drawer.Root>
			) : null}
		</div>
	);
}

/** Handles Open command menu for the drawer it is mounted in: its Search, and the menu's key pressed there. */
function DrawerMenu({ open }: { open: () => void }) {
	useCommand(OpenMenu, open);
	return null;
}

/** Width changes redraw only the desktop sidebar and its splitter, not the main area. */
function DesktopSidebar({
	rail,
	compact,
	foot,
	collapsed,
	setCollapsed,
}: {
	rail: ReactNode;
	compact: ReactNode;
	foot: (form: RailForm) => ReactNode;
	collapsed: boolean;
	setCollapsed: (collapsed: boolean) => void;
}) {
	const sidebar = useRef<HTMLElement>(null);
	const width = useRailWidth(sidebar);
	return (
		<>
			<Sidebar.Root
				className={styles.sidebar}
				collapsed={collapsed}
				onCollapsedChange={setCollapsed}
				render={<aside aria-label={messages.rail} data-sidebar="" ref={sidebar} />}
				style={width.width === undefined ? undefined : ({ "--rail-width": `${width.width}px` } as CSSProperties)}
			>
				<div className={styles.railTop} />
				{collapsed ? <div className={styles.compactTop}>{compact}</div> : null}
				<div className={styles.railContent}>
					<Sidebar.Content>{rail}</Sidebar.Content>
				</div>
				<Sidebar.Footer>{foot(collapsed ? "collapsed" : "sidebar")}</Sidebar.Footer>
			</Sidebar.Root>
			{collapsed ? null : (
				// biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter; <hr> takes no focus.
				<div
					aria-label={messages.resizeRail}
					aria-orientation="vertical"
					aria-valuemin={0}
					aria-valuenow={width.measured}
					className={styles.splitter}
					data-rail-splitter=""
					onKeyDown={width.onKeyDown}
					onPointerDown={width.onPointerDown}
					role="separator"
					tabIndex={0}
				/>
			)}
		</>
	);
}
