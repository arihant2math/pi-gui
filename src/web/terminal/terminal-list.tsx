// The desktop's list of the session's terminals on the pane's end edge, as an editor's terminal panel lists them
// (after Pi Roam's plugins/terminals/terminal-list.tsx): New at its top, then a row per terminal, each with its ×.
// With one terminal there is nothing to pick: the list is as narrow as its buttons, New over that terminal's ×.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { StopCircleIcon } from "@earendil-works/elanor-icons-react/stop-circle";
import { TerminalIcon } from "@earendil-works/elanor-icons-react/terminal";
import { FileTree, IconButton, Tooltip } from "@earendil-works/elanor-react";
import { memo, type SyntheticEvent, useMemo, useRef } from "react";
import type { PtyInfo } from "../../protocol/methods.ts";
import { useFocusOnward } from "../kernel/focus-onward.ts";
import { ConfirmPopover } from "../kit/confirm-popover.tsx";
import { messages } from "./messages.ts";
import styles from "./pane.module.css";
import type { PaneControls, TerminalListProps } from "./pane-controls.ts";

/** The list (see the file's head). */
export const TerminalList = memo(function TerminalList({ controls, rows, shown }: TerminalListProps) {
	// The tree's items, each carrying its row, the same array while the rows are (Elanor's tree asks for a stable one).
	const items = useMemo(() => rows.map((row) => ({ id: row.id, name: messages.terminal(row.number), row })), [rows]);
	const [only] = rows;
	return (
		<nav
			aria-label={messages.title}
			className={styles.list}
			data-single={rows.length === 1 ? "" : undefined}
			data-terminals-list=""
		>
			<div className={styles.listHead}>
				<Tooltip.Root>
					<Tooltip.Trigger
						render={
							<IconButton
								aria-label={messages.newTerminal}
								data-terminals-new=""
								disabled={controls.open === undefined || controls.pending}
								onClick={controls.open}
							/>
						}
					>
						<AddIcon />
					</Tooltip.Trigger>
					<Tooltip.Portal>
						<Tooltip.Positioner side="inline-start">
							<Tooltip.Popup>{messages.newTerminal}</Tooltip.Popup>
						</Tooltip.Positioner>
					</Tooltip.Portal>
				</Tooltip.Root>
				{rows.length === 1 && only !== undefined ? <CloseButton controls={controls} row={only} /> : null}
			</div>
			{rows.length === 1 ? null : (
				<FileTree.Root aria-label={messages.title} className={styles.rows} currentId={shown.id} items={items}>
					{({ node: { row, name } }) => (
						<FileTree.Item
							className={styles.row}
							data-terminals-ended={row.exited === undefined ? undefined : ""}
							data-terminals-item={row.id}
							onClick={(event) => {
								// What the × asks stands elsewhere on the page, yet React brings its clicks here too.
								if (event.currentTarget.contains(event.target as Element)) controls.show(row.id);
							}}
							onKeyDown={(event) => {
								// The tree leaves these two to the row, a div without a press of its own. Not those of what is
								// in the row: its ×, and the question the × asks.
								if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " "))
									return;
								event.preventDefault();
								controls.show(row.id);
							}}
						>
							<FileTree.ItemIcon className={styles.rowIcon}>
								<TerminalMark row={row} />
							</FileTree.ItemIcon>
							<FileTree.ItemLabel className={styles.rowLabel}>{name}</FileTree.ItemLabel>
							<span className={styles.rowClose}>
								<CloseButton controls={controls} row={row} />
							</span>
						</FileTree.Item>
					)}
				</FileTree.Root>
			)}
		</nav>
	);
});

/** A terminal's icon: the terminal's own while its shell runs, a stop mark once it ended. */
export function TerminalMark({ row }: { readonly row: PtyInfo }) {
	return row.exited === undefined ? <TerminalIcon aria-hidden /> : <StopCircleIcon aria-hidden />;
}

/** A press or a key on a row's × is not one on its row: the row doesn't show its terminal for it. */
function own(event: SyntheticEvent): void {
	event.stopPropagation();
}

/** A terminal's ×: one that still runs is closed after asking, in place; an ended one is taken off the list at once. */
function CloseButton({ controls, row }: { readonly controls: PaneControls; readonly row: PtyInfo }) {
	const button = useRef<HTMLButtonElement>(null);
	if (row.exited !== undefined) return <RemoveButton controls={controls} row={row} />;
	// The question gives the focus back once it is gone, but by then the × of a row not hovered is hidden again and takes
	// none. So it goes back as the question closes, unless it is on something else already (a press there closed it).
	const onOpenChange = (open: boolean) => {
		const held = document.activeElement;
		if (!open && (held === null || held === document.body || held.closest("[data-confirm-popover]") !== null))
			button.current?.focus({ preventScroll: true });
	};
	return (
		<ConfirmPopover
			act={messages.closeAct}
			// The row goes, and its × with it: the keys go to the terminal that shows then.
			onConfirm={() => controls.close(row.id).then(controls.focus)}
			onOpenChange={onOpenChange}
			text={messages.closeText}
			title={messages.closeTitle(row.number)}
			trigger={
				<IconButton
					aria-label={messages.close(row.number)}
					data-terminals-close={row.id}
					onClick={own}
					onKeyDown={own}
					ref={button}
				>
					<CloseIcon />
				</IconButton>
			}
		/>
	);
}

/** An ended terminal's ×. It goes with the terminal, and the focus goes on to the one that shows then. */
function RemoveButton({ controls, row }: { readonly controls: PaneControls; readonly row: PtyInfo }) {
	const button = useRef<HTMLButtonElement>(null);
	useFocusOnward(button);
	return (
		<IconButton
			aria-label={messages.remove(row.number)}
			data-terminals-close={row.id}
			onClick={(event) => {
				own(event);
				controls.remove(row.id);
			}}
			onKeyDown={own}
			ref={button}
		>
			<CloseIcon />
		</IconButton>
	);
}
