// The notices above the composer's field (after Pi Roam's plugins/transcript/composer.tsx): Elanor's `Notice`, a
// warning for a state the person can change, negative for something that was refused.

import { Notice } from "@earendil-works/elanor-react";
import type { MouseEvent } from "react";
import { messages } from "./messages.ts";

/** A notice's one action: its label and what a press does. */
export interface NoticeAction {
	label: string;
	run: () => void;
}

/**
 * A notice above the field: a `warning` for a state that holds until the person changes it, `negative` for something
 * pi refused. With `onClose` it has a ×, which calls it once the notice has closed.
 */
export function FieldNotice({
	semantic,
	text,
	action,
	onClose,
}: {
	semantic: "warning" | "negative";
	text: string;
	action?: NoticeAction;
	onClose?: () => void;
}) {
	return (
		<Notice.Root data-notice={semantic} onClose={onClose} semantic={semantic}>
			<Notice.Icon />
			<Notice.Title>{text}</Notice.Title>
			{action === undefined ? null : (
				<Notice.Actions>
					<Notice.Action onClick={action.run}>{action.label}</Notice.Action>
				</Notice.Actions>
			)}
			{onClose === undefined ? null : <Notice.Close aria-label={messages.close} />}
		</Notice.Root>
	);
}

/**
 * Keeps the focus where it is on a press of a control above the field (a ×, an action, a chip's Remove): on mouse
 * down, which browsers also fire after a tap; not on pointer down, whose cancelling suppresses the mouse events a
 * menu's trigger opens on (Elanor's own rule). A press on the notices' words keeps its default, so they select.
 */
export function keepFocusOnControls(event: MouseEvent<HTMLElement>): void {
	// Mouse events target elements, never text nodes.
	if ((event.target as Element).closest("button, a[href]") !== null) event.preventDefault();
}
