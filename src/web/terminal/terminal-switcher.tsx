// A phone's terminal switcher, at the top of the Terminals pane, where there is no room for the desktop's list (after
// Pi Roam's plugins/terminals/terminal-switcher.tsx): it names the terminal shown, and its menu holds the session's
// terminals, the shown one's Close, and New.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { KeyboardArrowDownIcon } from "@earendil-works/elanor-icons-react/keyboard-arrow-down";
import { ProjectSwitcher } from "@earendil-works/elanor-react";
import { memo, useRef, useState } from "react";
import { ConfirmPopover } from "../kit/confirm-popover.tsx";
import { Menu } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import styles from "./pane.module.css";
import type { TerminalListProps } from "./pane-controls.ts";
import { TerminalMark } from "./terminal-list.tsx";

/** The switcher's trigger and menu (see the file's head). */
export const TerminalSwitcher = memo(function TerminalSwitcher({ controls, rows, shown }: TerminalListProps) {
	const trigger = useRef<HTMLButtonElement>(null);
	// The terminal whose Close asks first, by id: the question stands at the switcher.
	const [asking, setAsking] = useState<string>();
	const running = shown.exited === undefined;
	return (
		<>
			<Menu.Root>
				<ProjectSwitcher.Trigger
					className={styles.switcher}
					data-terminals-switcher={shown.id}
					indicator={<KeyboardArrowDownIcon aria-hidden className={styles.chevron} />}
					ref={trigger}
				>
					<span className={styles.shown}>
						<span className={styles.shownIcon}>
							<TerminalMark row={shown} />
						</span>
						<span className={styles.label}>{messages.terminal(shown.number)}</span>
					</span>
				</ProjectSwitcher.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={4}>
						<Menu.Popup className={styles.menu} data-terminals-menu="">
							<Menu.Group>
								<Menu.GroupLabel>{messages.title}</Menu.GroupLabel>
								{rows.map((row) => (
									<Menu.Item
										aria-current={row.id === shown.id ? "true" : undefined}
										data-terminals-item={row.id}
										endAdornment={row.id === shown.id ? <CheckIcon /> : undefined}
										icon={<TerminalMark row={row} />}
										key={row.id}
										onClick={() => controls.show(row.id)}
									>
										<span className={styles.itemText}>
											<span className={styles.itemLabel}>{messages.terminal(row.number)}</span>
											{row.exited === undefined ? null : (
												<span className={styles.sub}>{messages.exitedShort(row.exited)}</span>
											)}
										</span>
									</Menu.Item>
								))}
							</Menu.Group>
							<Menu.Item
								data-terminals-close={shown.id}
								icon={<CloseIcon />}
								onClick={() => (running ? setAsking(shown.id) : controls.remove(shown.id))}
							>
								{running ? messages.close(shown.number) : messages.remove(shown.number)}
							</Menu.Item>
							<Menu.Separator />
							<Menu.Item
								data-terminals-new=""
								disabled={controls.open === undefined || controls.pending}
								icon={<AddIcon />}
								onClick={controls.open}
							>
								{messages.newTerminal}
							</Menu.Item>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			{asking === shown.id ? (
				<ConfirmPopover
					act={messages.closeAct}
					anchor={trigger.current}
					onConfirm={() => controls.close(shown.id)}
					onOpenChange={(open) => (open ? undefined : setAsking(undefined))}
					open
					text={messages.closeText}
					title={messages.closeTitle(shown.number)}
				/>
			) : null}
		</>
	);
});
