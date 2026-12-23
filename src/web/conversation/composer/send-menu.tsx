// From Pi Roam's plugins/transcript/send-menu.tsx, without chat mode's third item; the items' keys are the commands'
// own, as the person's `keybindings.json` has them.
//
// Send with its menu of Steer and Queue (Max's Composer spec, "Sending while the agent works").

import { Composer } from "@earendil-works/elanor-react";
import { useMemo, useRef } from "react";
import { FirstKeyCaps } from "../../commands/key-caps.tsx";
import { ContextMenu } from "../../kit/overlays.ts";
import styles from "./composer.module.css";
import { Queue, Send } from "./composer-keys.ts";
import { messages } from "./messages.ts";
import type { Behavior } from "./sending.ts";
import { useTouch } from "./touch.ts";

/** Send, which steers, with its menu: `sendAs` sends the message as the item picked asks. */
export function SendMenu({
	sendAs,
	disabled,
	menu,
}: {
	readonly sendAs: (how: Behavior) => void;
	/** Nothing is written: Send is disabled and the menu doesn't open. */
	readonly disabled: boolean;
	/** A run goes on: steering and queueing mean something, and the menu opens. */
	readonly menu: boolean;
}) {
	const touch = useTouch();
	const actions = Composer.useActions();
	// Read in the same event as the change: the press a long press ends with must not send as well.
	const open = useRef(false);
	const button = useRef<HTMLButtonElement>(null);
	// Placed against Send, not the pointer (a context menu's default).
	const anchor = useMemo(
		() => ({ getBoundingClientRect: () => button.current?.getBoundingClientRect() ?? new DOMRect() }),
		[],
	);
	return (
		<ContextMenu.Root
			disabled={disabled || !menu}
			onOpenChange={(next) => {
				open.current = next;
			}}
		>
			<ContextMenu.Trigger render={<span className={styles.sendMenuTrigger} />}>
				<Composer.Submit
					aria-label={messages.send}
					data-composer-send=""
					disabled={disabled}
					onClick={(event) => {
						if (open.current) event.preventDefault();
					}}
					ref={button}
				/>
			</ContextMenu.Trigger>
			<ContextMenu.Portal>
				<ContextMenu.Positioner align="end" anchor={anchor} side="top" sideOffset={4}>
					<ContextMenu.Popup
						className={styles.sendMenu}
						data-composer-send-menu=""
						// Back to the text, not to Send (disabled once the message went); not on a touch screen, where the
						// focus would raise the keyboard.
						finalFocus={() => {
							if (!touch) actions.focus({ at: "caret" });
							return false;
						}}
					>
						<ContextMenu.Item
							className={styles.sendMenuItem}
							data-composer-send-as="steer"
							endAdornment={touch ? undefined : <FirstKeyCaps command={Send} />}
							onClick={() => sendAs("steer")}
						>
							{messages.steer}
						</ContextMenu.Item>
						<ContextMenu.Item
							className={styles.sendMenuItem}
							data-composer-send-as="followUp"
							endAdornment={touch ? undefined : <FirstKeyCaps command={Queue} />}
							onClick={() => sendAs("followUp")}
						>
							{messages.queue}
						</ContextMenu.Item>
					</ContextMenu.Popup>
				</ContextMenu.Positioner>
			</ContextMenu.Portal>
		</ContextMenu.Root>
	);
}
