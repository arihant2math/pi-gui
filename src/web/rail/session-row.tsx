// After Pi Roam's rail row (apps/roam/plugins/coding/rail-row-view.tsx): one session's line on the rail's row grid.
// Its name is a link to the session over the whole line; at its end its time, or its status mark in the time's
// place, and on a desktop ⋯ in the same cell while the line is hovered or focused. The row's menu is the rail's one
// menu, opened for this row; what the menu starts (a rename, an export, a delete) happens in place here.

import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { MoreHorizIcon } from "@earendil-works/elanor-icons-react/more-horiz";
import { UndoIcon } from "@earendil-works/elanor-icons-react/undo";
import { IconButton, SideNavigation } from "@earendil-works/elanor-react";
import { type CSSProperties, type MouseEvent, memo, type RefObject, useLayoutEffect, useRef } from "react";
import { hrefOf } from "../app/router.ts";
import { ConfirmPopover } from "../kit/confirm-popover.tsx";
import { Menu } from "../kit/overlays.ts";
import { TimeAgo } from "../kit/time-ago.ts";
import { messages } from "./messages.ts";
import styles from "./rail.module.css";
import type { RailSession } from "./rail-model.ts";
import { RenameField } from "./rail-rename.tsx";
import { orNotice, type SessionActions } from "./session-actions.ts";
import { SessionExport } from "./session-export.tsx";
import { SessionMark } from "./session-mark.tsx";

/** What a row's menu started and the row now shows in place. */
export type RowAct = "rename" | "export" | "delete";

/** What the rail's rows share: its one menu, and the act in progress at one of them. */
export interface RowsShared {
	menu: ReturnType<typeof Menu.createHandle>;
	acting: { row: string; act: RowAct } | undefined;
	onActEnd: () => void;
}

/** A session's line. `act` is what its menu started, `onActEnd` leaves it; `menu` is the rail's row menu. */
export const SessionRow = memo(function SessionRow({
	row,
	act,
	onActEnd,
	actions,
	menu,
}: {
	row: RailSession;
	act: RowAct | undefined;
	onActEnd: () => void;
	actions: SessionActions;
	menu: ReturnType<typeof Menu.createHandle>;
}) {
	const line = useRef<HTMLDivElement>(null);
	const name = row.name ?? messages.untitled;
	return (
		<li>
			<div
				className={styles.line}
				data-rail-row={row.key}
				data-rail-session={row.id}
				ref={line}
				style={{ "--rail-depth": row.depth + 1 } as CSSProperties}
			>
				{act === "rename" ? (
					<RenameField name={name} onEnd={onActEnd} rename={(next) => actions.rename(row.id, next)} />
				) : null}
				<SideNavigation.Link
					active={row.selected}
					className={styles.link}
					hidden={act === "rename"}
					href={hrefOf({ screen: "session", session: row.id })}
					onMouseEnter={(event) => titleRow(event, name, row.project)}
				>
					<span className={styles.name} data-rail-name="">
						{name}
					</span>
				</SideNavigation.Link>
				<span className={styles.end}>
					<span className={styles.cell}>
						<span className={styles.status}>
							{row.mark === "idle" ? null : <SessionMark status={row.mark} />}
						</span>
						<TimeAgo at={row.at} className={styles.meta} />
						<span className={styles.reveal}>
							<SettleButton actions={actions} row={row} />
							<Menu.Trigger
								handle={menu}
								payload={row.key}
								render={
									<IconButton aria-label={messages.more(name)} className={styles.more} density="compact" />
								}
							>
								<MoreHorizIcon />
							</Menu.Trigger>
						</span>
					</span>
				</span>
			</div>
			<RowActPopovers act={act} actions={actions} anchor={line} onActEnd={onActEnd} row={row} />
		</li>
	);
});

/** What a row's Delete… and Export… open at it. */
export function RowActPopovers({
	row,
	act,
	onActEnd,
	actions,
	anchor,
}: {
	row: RailSession;
	act: RowAct | undefined;
	onActEnd: () => void;
	actions: SessionActions;
	/** The row's line. */
	anchor: RefObject<HTMLDivElement | null>;
}) {
	const name = row.name ?? messages.untitled;
	// Where the focus goes once this row was deleted; nothing while it wasn't.
	const onward = useRef<HTMLElement[]>(undefined);
	useLayoutEffect(
		() => () => {
			const links = onward.current;
			if (links === undefined) return;
			// After the commit that takes the row away, which leaves the focus it or its question held on nothing.
			queueMicrotask(() => {
				if (document.activeElement === document.body) links.find((link) => link.isConnected)?.focus();
			});
		},
		[],
	);
	if (act === "delete")
		return (
			<ConfirmPopover
				act={messages.deleteAct}
				anchor={anchor.current}
				onConfirm={() => {
					// Read before the delete: the row may go before its answer comes.
					onward.current = linksAround(anchor.current);
					return actions.remove(row.id).catch((error: unknown) => {
						onward.current = undefined;
						throw error;
					});
				}}
				onOpenChange={(open) => (open ? undefined : onActEnd())}
				open
				text={messages.deleteText}
				title={messages.deleteTitle(name)}
			/>
		);
	if (act === "export")
		return (
			<SessionExport
				anchor={anchor.current}
				exportTo={(format) => actions.exportTo(row.id, format)}
				name={name}
				onClose={onActEnd}
			/>
		);
	return null;
}

/** The links the focus can go on to from the row at `line`, nearest first: the rows after it, those before it, New. */
function linksAround(line: HTMLElement | null): HTMLElement[] {
	const rail = line?.closest("[data-rail]");
	if (line == null || rail == null) return [];
	const links = [...rail.querySelectorAll<HTMLElement>("[data-rail-row] a[href], [data-rail-new]")];
	const at = links.findIndex((link) => line.contains(link));
	return [...links.slice(at + 1), ...links.slice(0, at).reverse()];
}

/** Settle, or its way back, beside a row's ⋯ on a desktop; a phone has it in the menu. Nothing where neither can be. */
export function SettleButton({ row, actions }: { row: RailSession; actions: SessionActions }) {
	const { settle } = row;
	if (settle === undefined) return null;
	const title = messages[settle];
	return (
		<IconButton
			aria-label={messages.settleNamed(title, row.name ?? messages.untitled)}
			className={styles.settle}
			density="compact"
			onClick={() => orNotice(title, () => actions.settle(row.id, settle === "settle"))}
			title={title}
		>
			{settle === "settle" ? <CheckIcon /> : <UndoIcon />}
		</IconButton>
	);
}

/**
 * Gives a hovered row's link its full `name` as its tooltip while the row ends it in an ellipsis, and in Recent always,
 * with its `project`. Measured on each hover, as the rail's width and the row's end change the name's room.
 */
function titleRow(
	{ currentTarget: link }: MouseEvent<HTMLAnchorElement>,
	name: string,
	project: string | undefined,
): void {
	if (project !== undefined) {
		link.title = `${name}\n${project}`;
		return;
	}
	const shown = link.querySelector("[data-rail-name]");
	if (shown !== null && shown.scrollWidth > shown.clientWidth) link.title = name;
	else link.removeAttribute("title");
}
