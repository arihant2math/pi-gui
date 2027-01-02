// After Pi Roam's rail (apps/roam/plugins/coding/rail-view.tsx): the same on a desktop sidebar and in a phone's
// drawer. New and Search, then Recent and the projects; or, where the person chose it, the thread list (threads.tsx)
// under the project it shows. The rows share one menu (right click on a row, its ⋯, or Shift+F10 or the ContextMenu
// key on it; on a phone ⋯ opens it as a sheet from the bottom): Rename, Fork, Share…, Export…, Copy path, and
// apart from them Delete…; what an item starts happens in place at the row.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { ContentCopyIcon } from "@earendil-works/elanor-icons-react/content-copy";
import { DeleteIcon } from "@earendil-works/elanor-icons-react/delete";
import { DownloadIcon } from "@earendil-works/elanor-icons-react/download";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { SearchIcon } from "@earendil-works/elanor-icons-react/search";
import { ShareIcon } from "@earendil-works/elanor-icons-react/share";
import { UndoIcon } from "@earendil-works/elanor-icons-react/undo";
import { Button, ButtonLink, type ContextMenuRootChangeEventDetails, Stack } from "@earendil-works/elanor-react";
import {
	type ComponentType,
	Fragment,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { hrefOf } from "../app/router.ts";
import { runDeclared } from "../builtin/other-commands.ts";
import { useCommandKeys } from "../commands/commands.ts";
import { OpenMenu } from "../commands/menu.tsx";
import { ContextMenu, Menu } from "../kit/overlays.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { ActionRow, RowSheet } from "../settings/rows.tsx";
import { messages } from "./messages.ts";
import { ProjectView } from "./project-view.tsx";
import styles from "./rail.module.css";
import { linksAround, passFocus } from "./rail-focus.ts";
import type { RailSession } from "./rail-model.ts";
import { orNotice, type SessionActions, useSessionActions } from "./session-actions.ts";
import type { RowAct, RowsShared } from "./session-row.tsx";
import { ThreadRows, ThreadScope } from "./threads.tsx";
import { type Rail, useRail } from "./use-rail.ts";

/** The rail over the page's stores; `form` draws one form whatever the person chose. */
export function RailView({ form }: { form?: "projects" | "threads" }) {
	return <RailOver actions={useSessionActions()} rail={useRail(form)} />;
}

/** The rail over `rail` (see the file's head). */
function RailOver({ rail, actions }: { rail: Rail; actions: SessionActions }) {
	const keys = useCommandKeys(OpenMenu);
	// A list of one project says where the next session belongs.
	const folder = rail.kind === "threads" ? rail.threads.scope?.cwd : undefined;
	const nav = useRef<HTMLElement>(null);
	const retryButton = useRef<HTMLButtonElement>(null);
	// Whether Retry had the focus as it was pressed: it goes while the list loads.
	const retried = useRef(false);
	useLayoutEffect(() => {
		if (!retried.current || rail.kind === "loading") return;
		retried.current = false;
		const first = (what: string) => nav.current?.querySelector<HTMLElement>(what);
		passFocus(() => [retryButton.current, first("[data-rail-row] a[href]"), first("[data-rail-new]")]);
	}, [rail.kind]);
	return (
		<nav aria-label={messages.rail} className={styles.rail} data-rail="" ref={nav}>
			<Stack align="stretch" className={`${styles.controls} ${styles.actions}`}>
				<ButtonLink
					data-rail-new=""
					hierarchy="tertiary"
					href={hrefOf({ screen: "start", folder })}
					iconStart={<AddIcon />}
				>
					<span className={styles.name}>{messages.new}</span>
				</ButtonLink>
				{/* By its command: in a phone's drawer the frame handles it, closing the drawer first. */}
				<Button hierarchy="tertiary" iconStart={<SearchIcon />} onClick={() => runDeclared(OpenMenu)}>
					<span className={styles.name}>{messages.search}</span>
					{keys === undefined ? null : <span className={styles.keys}>{keys}</span>}
				</Button>
				{rail.kind === "threads" && rail.threads.projects.length > 0 ? (
					<ThreadScope onPick={rail.setScope} threads={rail.threads} />
				) : null}
			</Stack>
			{rail.kind === "loading" ? (
				<p className={styles.quiet}>{messages.loading}</p>
			) : rail.kind === "failed" ? (
				<div>
					<p className={styles.quiet} role="alert">
						{messages.couldntLoad}
					</p>
					<Button
						className={styles.below}
						density="compact"
						hierarchy="secondary"
						onClick={() => {
							retried.current = document.activeElement === retryButton.current;
							rail.retry();
						}}
						ref={retryButton}
					>
						{messages.retry}
					</Button>
				</div>
			) : (rail.kind === "threads" ? rail.threads.projects : rail.projects).length === 0 ? (
				<p className={styles.quiet}>{messages.empty}</p>
			) : rail.kind === "threads" ? (
				<Rows actions={actions} hold={rail.hold} rows={[...rail.threads.active, ...rail.threads.settled.rows]}>
					{(shared) => (
						<ThreadRows
							actions={actions}
							fold={rail.fold}
							shared={shared}
							showMore={rail.showMore}
							threads={rail.threads}
						/>
					)}
				</Rows>
			) : (
				<Projects actions={actions} rail={rail} />
			)}
		</nav>
	);
}

/** Recent and the projects. */
function Projects({ rail, actions }: { rail: Extract<Rail, { kind: "ready" }>; actions: SessionActions }) {
	const groups = [rail.recent, ...rail.projects];
	return (
		<Rows actions={actions} hold={rail.hold} rows={groups.flatMap((group) => group.rows)}>
			{({ menu, acting, onActEnd }) =>
				groups.map((project) => (
					<ProjectView
						acting={
							acting !== undefined && project.rows.some((row) => row.key === acting.row) ? acting : undefined
						}
						actions={actions}
						fold={rail.fold}
						key={project.cwd}
						menu={menu}
						onActEnd={onActEnd}
						project={project}
						showMore={rail.showMore}
					/>
				))
			}
		</Rows>
	);
}

/**
 * The rail's list, `rows` being every session's row in it, under the rows' one menu. The row the person is at is held
 * (`hold`), so the list moving under them takes away neither it nor what is open at it.
 */
function Rows({
	rows: all,
	hold,
	actions,
	children,
}: {
	rows: RailSession[];
	hold: (row: RailSession | undefined) => void;
	actions: SessionActions;
	children: (shared: RowsShared) => ReactNode;
}) {
	const narrow = useNarrowViewport();
	const [menu] = useState(() => Menu.createHandle());
	// The row a right click opened the menu for, by its key.
	const [pointed, setPointed] = useState<string>();
	const pointedMenu = useRef<{ close: () => void; unmount: () => void }>(null);
	// The row either menu is open for.
	const [opened, setOpened] = useState<string>();
	// The line of the row a menu last opened for, and the links around it: the row may be gone as the menu's popup goes.
	const openedAt = useRef<{ line: Element | null | undefined; links: HTMLElement[] }>(undefined);
	// The row whose menu a phone shows as its sheet.
	const [sheet, setSheet] = useState<string>();
	const [acting, setActing] = useState<{ row: string; act: RowAct }>();
	const onActEnd = useCallback(() => setActing(undefined), []);
	const rows = useMemo(() => new Map(all.map((row) => [row.key, row])), [all]);
	const at = acting?.row ?? sheet ?? opened;
	const atRow = at === undefined ? undefined : rows.get(at);
	useLayoutEffect(() => {
		hold(atRow);
		if (at === undefined || atRow !== undefined) return;
		// Its session was deleted, or its project folded: what was open at it ends, and is not there if it comes back.
		setActing(undefined);
		setSheet(undefined);
		menu.close();
		pointedMenu.current?.close();
	}, [at, atRow, hold, menu]);
	useLayoutEffect(() => () => hold(undefined), [hold]);
	// A right click off a session's row is the browser's: the rows' menu has nothing to say there.
	const onContextMenu = (event: MouseEvent) => {
		const key = rowKey(event.target);
		if (key === undefined) event.stopPropagation();
		else setPointed(key);
	};
	// A phone has no room for a popup beside a row: either menu opens the row's sheet in its place.
	const onOpenChange = (open: boolean, details: ContextMenuRootChangeEventDetails) => {
		const from = details.trigger ?? details.event.target;
		const key = open ? rowKey(from) : undefined;
		if (open) {
			const line = (from as Element | null)?.closest?.("[data-rail-row]");
			openedAt.current = { line, links: linksAround(line) };
		}
		if (!open || !narrow) return setOpened(key);
		details.cancel();
		setSheet(key);
	};
	// Where the menu's key was pressed (a row's link): the menu's close gives it the focus back, not ⋯.
	const keyedFrom = useRef<HTMLElement>(undefined);
	// The menu's keys open ⋯'s menu, at the row: Chromium on macOS makes no `contextmenu` event of Shift+F10.
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
		const from = event.target as HTMLElement;
		const more = from.closest("[data-rail-row]")?.querySelector("[aria-haspopup='menu']");
		// A press in the name's field keeps the browser's menu.
		if (more == null || from.closest("input") !== null) return;
		event.preventDefault();
		keyedFrom.current = from;
		menu.open(more.id);
	};
	const finalFocus = () => {
		const from = keyedFrom.current;
		keyedFrom.current = undefined;
		// What an item started may hold the focus by now (the name's field): it stays there.
		const at = document.activeElement;
		if (at !== null && at !== document.body && at.closest("[role='menu'], [data-row-sheet]") === null) return false;
		const row = openedAt.current;
		if (row?.line?.isConnected === false) return row.links.find((link) => link.isConnected) ?? true;
		return from ?? true;
	};
	const itemsOf = (key: unknown) => {
		const row = typeof key === "string" ? rows.get(key) : undefined;
		return row === undefined ? [] : rowItems(row, actions, (act) => setActing({ row: row.key, act }));
	};
	const items = (key: unknown) =>
		itemsOf(key).map(({ title, Icon, run, danger }) => (
			<Fragment key={title}>
				{danger ? <Menu.Separator /> : null}
				<Menu.Item className={danger ? styles.danger : undefined} icon={<Icon />} onClick={run}>
					{title}
				</Menu.Item>
			</Fragment>
		));
	const sheetRow = sheet === undefined ? undefined : rows.get(sheet);
	return (
		<ContextMenu.Root actionsRef={pointedMenu} onOpenChange={onOpenChange}>
			<ContextMenu.Trigger
				onContextMenuCapture={onContextMenu}
				onKeyDown={onKeyDown}
				render={<ul className={styles.projects} />}
			>
				{children({ menu, acting, onActEnd })}
			</ContextMenu.Trigger>
			<ContextMenu.Portal>
				<ContextMenu.Positioner>
					<ContextMenu.Popup finalFocus={finalFocus}>{items(pointed)}</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
			<Menu.Root handle={menu} onOpenChange={onOpenChange}>
				{({ payload }) => (
					<Menu.Portal>
						<Menu.Positioner align="start">
							<Menu.Popup finalFocus={finalFocus}>{items(payload)}</Menu.Popup>
						</Menu.Positioner>
					</Menu.Portal>
				)}
			</Menu.Root>
			<RowSheet
				finalFocus={finalFocus}
				onOpenChange={(open) => (open ? undefined : setSheet(undefined))}
				open={sheetRow !== undefined}
				title={sheetRow?.name ?? messages.untitled}
			>
				{itemsOf(sheet).map(({ title, Icon, run, danger }) => (
					<ActionRow
						danger={danger}
						Icon={Icon}
						key={title}
						label={title}
						onChoose={() => {
							setSheet(undefined);
							run();
						}}
						plain
					/>
				))}
			</RowSheet>
		</ContextMenu.Root>
	);
}

/** The key of the session row `target` is in. */
function rowKey(target: EventTarget | null | undefined): string | undefined {
	return (target as Element | null)?.closest?.("[data-rail-row]")?.getAttribute("data-rail-row") ?? undefined;
}

/** One item of a session row's menu. */
interface RowItem {
	title: string;
	Icon: ComponentType;
	run: () => void;
	/** Apart from the others, in the danger colour. */
	danger?: boolean;
}

/** A session row's menu, Delete… last. `start` begins an act the row shows in place. */
function rowItems(row: RailSession, actions: SessionActions, start: (act: RowAct) => void): RowItem[] {
	const name = row.name ?? messages.untitled;
	const { settle } = row;
	const run = (title: string, act: () => Promise<unknown>) => () => orNotice(title, act);
	const settling: RowItem[] =
		settle === undefined
			? []
			: [
					{
						title: messages[settle],
						Icon: settle === "settle" ? CheckIcon : UndoIcon,
						run: run(messages[settle], () => actions.settle(row.id, settle === "settle")),
					},
				];
	return [
		...settling,
		{ title: messages.rename, Icon: EditIcon, run: () => start("rename") },
		{
			title: messages.fork,
			Icon: CallSplitIcon,
			run: run(`${messages.fork} “${name}”`, () => actions.fork(row.id)),
		},
		{ title: messages.share, Icon: ShareIcon, run: () => start("share") },
		{ title: messages.export, Icon: DownloadIcon, run: () => start("export") },
		{
			title: messages.copyPath,
			Icon: ContentCopyIcon,
			run: run(messages.copyPath, () => navigator.clipboard.writeText(row.file)),
		},
		{ title: messages.delete, Icon: DeleteIcon, run: () => start("delete"), danger: true },
	];
}
