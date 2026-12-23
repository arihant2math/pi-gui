// A sheet: a long text to read, over whatever opened it (the changelog, a session's system prompt). On a desktop a
// modal as wide as a content column and no taller than the window, its title and Close on one line above the text,
// which scrolls; on a phone a sheet at the window's height, its title in the bar's middle and Close at the bar's end,
// as the settings modal's pages. Escape, Close and a press outside close it.

import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { Drawer, IconButton, Modal } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { ScopeContext, useScope } from "../commands/scope.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { messages } from "./messages.ts";
import modal from "./settings-modal.module.css";
import styles from "./sheet.module.css";

/** What a `Sheet` takes. */
export interface SheetProps {
	title: string;
	open: boolean;
	onClose: () => void;
	/** What it shows under its title, scrolling. */
	children: ReactNode;
}

/** A long text to read over what opened it (see the file's head). */
export function Sheet({ title, open, onClose, children }: SheetProps) {
	const narrow = useNarrowViewport();
	// A modal command scope: a key pressed inside never runs a command of what lies under it.
	const { scope, ref } = useScope({ modal: true });
	const onOpenChange = (next: boolean) => {
		if (!next) onClose();
	};
	if (narrow)
		return (
			<Drawer.Root onOpenChange={onOpenChange} open={open}>
				<Drawer.Portal>
					<Drawer.Backdrop />
					<Drawer.Viewport>
						<Drawer.Popup className={`${modal.sheet} ${styles.drawer}`} data-sheet="" ref={ref}>
							<ScopeContext value={scope}>
								<div className={modal.sheetBar}>
									<Drawer.Title className={modal.sheetTitle}>{title}</Drawer.Title>
									<Drawer.Close render={<IconButton aria-label={messages.close} className={modal.touch} />}>
										<CloseIcon />
									</Drawer.Close>
								</div>
								<div className={styles.text}>{children}</div>
							</ScopeContext>
						</Drawer.Popup>
					</Drawer.Viewport>
				</Drawer.Portal>
			</Drawer.Root>
		);
	return (
		<Modal.Root onOpenChange={onOpenChange} open={open}>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport>
					<Modal.Popup className={styles.modal} data-sheet="" ref={ref}>
						<ScopeContext value={scope}>
							<div className={styles.head}>
								<Modal.Title className={styles.title}>{title}</Modal.Title>
								<Modal.Close render={<IconButton aria-label={messages.close} density="default" />}>
									<CloseIcon />
								</Modal.Close>
							</div>
							<div className={styles.text}>{children}</div>
						</ScopeContext>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}
