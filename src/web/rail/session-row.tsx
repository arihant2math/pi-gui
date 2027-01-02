// After Pi Roam's rail row (apps/roam/plugins/coding/rail-row-view.tsx): one session's line on the rail's row grid.
// Its name is a link to the session over the whole line; at its end its time, or its status mark in the time's
// place, and on a desktop ⋯ in the same cell while the line is hovered or focused. The row's menu is the rail's one
// menu, opened for this row; what the menu starts (a rename, a share, an export, a delete) happens in place here.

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
import { linksAround, passFocus } from "./rail-focus.ts";
import type { RailSession } from "./rail-model.ts";
import { RenameField } from "./rail-rename.tsx";
import { orNotice, type SessionActions } from "./session-actions.ts";
import { SessionExport } from "./session-export.tsx";
import { SessionMark } from "./session-mark.tsx";
import { SessionShare } from "./session-share.tsx";

/** What a row's menu started and the row now shows in place. */
export type RowAct = "rename" | "share" | "export" | "delete";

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

/** What a row's Delete…, Share… and Export… open at it, and where its focus goes when the row does. */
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
	// The row may go with the focus in it (settled, deleted, pushed out of Recent), or as what its menu opened at it
	// ends and lets it go. A rename says itself where its focus goes.
	useLayoutEffect(() => {
		const line = anchor.current;
		return () => {
			const asked = act !== undefined && act !== "rename";
			if (!asked && !line?.contains(document.activeElement)) return;
			const links = linksAround(line);
			passFocus(() => (line?.isConnected ? [] : links));
		};
	}, [act, anchor]);
	if (act === "delete")
		return (
			<ConfirmPopover
				act={messages.deleteAct}
				anchor={anchor.current}
				onConfirm={() => actions.remove(row.id)}
				onOpenChange={(open) => (open ? undefined : onActEnd())}
				open
				text={messages.deleteText}
				title={messages.deleteTitle(name)}
			/>
		);
	if (act === "share")
		return (
			<SessionShare
				anchor={anchor.current}
				name={name}
				onClose={onActEnd}
				preferred={() => actions.shareDestination(row.cwd)}
				share={(destination, visibility) => actions.share(row.id, destination, visibility)}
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
