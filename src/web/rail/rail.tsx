// After Pi Roam's rail (apps/roam/plugins/coding/rail-view.tsx): the same on a desktop sidebar and in a phone's
// drawer. New and Search, then the projects. The rows share one menu (right click on a row, or its ⋯): Rename,
// Fork, Export…, Copy path, and apart from them Delete…; what an item starts happens in place at the row.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { ContentCopyIcon } from "@earendil-works/elanor-icons-react/content-copy";
import { DeleteIcon } from "@earendil-works/elanor-icons-react/delete";
import { DownloadIcon } from "@earendil-works/elanor-icons-react/download";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { SearchIcon } from "@earendil-works/elanor-icons-react/search";
import { Button, ButtonLink, Stack } from "@earendil-works/elanor-react";
import { type MouseEvent, useCallback, useMemo, useState } from "react";
import { hrefOf } from "../app/router.ts";
import { useCommandKeys } from "../commands/commands.ts";
import { OpenMenu } from "../commands/menu.tsx";
import { openMenu } from "../commands/menu-store.ts";
import { ContextMenu, Menu } from "../kit/overlays.ts";
import { messages as noticeMessages } from "../notices/messages.ts";
import { errorText, notify } from "../notices/notices.ts";
import { messages } from "./messages.ts";
import { ProjectView } from "./project-view.tsx";
import styles from "./rail.module.css";
import type { RailSession } from "./rail-model.ts";
import { type SessionActions, useSessionActions } from "./session-actions.ts";
import type { RowAct } from "./session-row.tsx";
import { type Rail, useRail } from "./use-rail.ts";

/** The rail over the page's stores. */
export function RailView() {
	return <RailOver actions={useSessionActions()} rail={useRail()} />;
}

/** The rail over `rail` (see the file's head). */
function RailOver({ rail, actions }: { rail: Rail; actions: SessionActions }) {
	const keys = useCommandKeys(OpenMenu);
	return (
		<nav aria-label={messages.rail} className={styles.rail} data-rail="">
			<Stack align="stretch" className={`${styles.controls} ${styles.actions}`}>
				<ButtonLink hierarchy="tertiary" href={hrefOf({ screen: "start" })} iconStart={<AddIcon />}>
					<span className={styles.name}>{messages.new}</span>
				</ButtonLink>
				<Button hierarchy="tertiary" iconStart={<SearchIcon />} onClick={() => openMenu()}>
					<span className={styles.name}>{messages.search}</span>
					{keys === undefined ? null : <span className={styles.keys}>{keys}</span>}
				</Button>
			</Stack>
			{rail.kind === "loading" ? (
				<p className={styles.quiet}>{messages.loading}</p>
			) : rail.kind === "failed" ? (
				<div>
					<p className={styles.quiet} role="alert">
						{messages.couldntLoad}
					</p>
					<Button className={styles.below} density="compact" hierarchy="secondary" onClick={rail.retry}>
						{messages.retry}
					</Button>
				</div>
			) : rail.projects.length === 0 ? (
				<p className={styles.quiet}>{messages.empty}</p>
			) : (
				<Projects actions={actions} rail={rail} />
			)}
		</nav>
	);
}

/** The projects, under the rows' one menu. */
function Projects({ rail, actions }: { rail: Extract<Rail, { kind: "ready" }>; actions: SessionActions }) {
	const [menu] = useState(() => Menu.createHandle());
	// The row a right click opened the menu for.
	const [pointed, setPointed] = useState<string>();
	const [acting, setActing] = useState<{ session: string; act: RowAct }>();
	const onActEnd = useCallback(() => setActing(undefined), []);
	const rows = useMemo(
		() => new Map(rail.projects.flatMap((project) => project.rows.map((row) => [row.id, row] as const))),
		[rail.projects],
	);
	// A right click off a session's row is the browser's: the rows' menu has nothing to say there.
	const onContextMenu = (event: MouseEvent) => {
		const line = (event.target as Element).closest("[data-rail-session]");
		const id = line?.getAttribute("data-rail-session") ?? undefined;
		if (id === undefined) event.stopPropagation();
		else setPointed(id);
	};
	const items = (id: unknown) => {
		const row = typeof id === "string" ? rows.get(id) : undefined;
		return row === undefined ? null : (
			<RowMenuItems actions={actions} row={row} start={(act) => setActing({ session: row.id, act })} />
		);
	};
	return (
		<ContextMenu.Root>
			<ContextMenu.Trigger onContextMenuCapture={onContextMenu} render={<ul className={styles.projects} />}>
				{rail.projects.map((project) => (
					<ProjectView
						acting={
							acting !== undefined && project.rows.some((row) => row.id === acting.session) ? acting : undefined
						}
						actions={actions}
						fold={rail.fold}
						key={project.cwd}
						menu={menu}
						onActEnd={onActEnd}
						project={project}
						showMore={rail.showMore}
					/>
				))}
			</ContextMenu.Trigger>
			<ContextMenu.Portal>
				<ContextMenu.Positioner>
					<ContextMenu.Popup>{items(pointed)}</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
			<Menu.Root handle={menu}>
				{({ payload }) => (
					<Menu.Portal>
						<Menu.Positioner align="start">
							<Menu.Popup>{items(payload)}</Menu.Popup>
						</Menu.Positioner>
					</Menu.Portal>
				)}
			</Menu.Root>
		</ContextMenu.Root>
	);
}

/** A session row's menu items. `start` begins an act the row shows in place. */
function RowMenuItems({
	row,
	actions,
	start,
}: {
	row: RailSession;
	actions: SessionActions;
	start: (act: RowAct) => void;
}) {
	const name = row.name ?? messages.untitled;
	// An act with no place of its own to say a failure says it as a notice.
	const run = (title: string, act: () => Promise<unknown>) => () => {
		act().catch((error: unknown) => notify("error", noticeMessages.failed(title, errorText(error))));
	};
	return (
		<>
			<Menu.Item icon={<EditIcon />} onClick={() => start("rename")}>
				{messages.rename}
			</Menu.Item>
			<Menu.Item icon={<CallSplitIcon />} onClick={run(`${messages.fork} “${name}”`, () => actions.fork(row.id))}>
				{messages.fork}
			</Menu.Item>
			<Menu.Item icon={<DownloadIcon />} onClick={() => start("export")}>
				{messages.export}
			</Menu.Item>
			<Menu.Item
				icon={<ContentCopyIcon />}
				onClick={run(messages.copyPath, () => navigator.clipboard.writeText(row.file))}
			>
				{messages.copyPath}
			</Menu.Item>
			<Menu.Separator />
			<Menu.Item className={styles.danger} icon={<DeleteIcon />} onClick={() => start("delete")}>
				{messages.delete}
			</Menu.Item>
		</>
	);
}
