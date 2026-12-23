// The composer's text field with its keys (after `onPromptKey` of Pi Roam's plugins/transcript/composer.tsx): Send
// and Queue send, New line breaks the line, the arrow keys on the first and last line recall what was sent. The keys
// are the person's to change; any other key goes on to Elanor's editor.

import { Composer } from "@earendil-works/elanor-react";
import { type KeyboardEvent, memo } from "react";
import type { Message, PasteChip } from "./chips.tsx";
import { isKeyOf, NewLine, Queue, Send } from "./composer-keys.ts";
import { messages } from "./messages.ts";
import type { Behavior } from "./sending.ts";
import { useTouch } from "./touch.ts";

/** Whether the list at the caret shows items: Enter picks one then. A list saying only "Nothing found" picks none. */
function listShows(prompt: HTMLElement): boolean {
	if (!prompt.hasAttribute("data-popup-open")) return false;
	const list = document.getElementById(prompt.getAttribute("aria-controls") ?? "");
	return list?.querySelector('[role="option"]') != null;
}

/**
 * The field: `sendAs` sends what is written, `history` is what the arrow keys recall, oldest first; `placeholder`
 * stands in the empty field where the conversation has words of its own for it.
 */
export const MessagePrompt = memo(function MessagePrompt({
	history,
	sendAs,
	placeholder = messages.placeholder,
}: {
	readonly history: readonly Message[];
	readonly sendAs: (how: Behavior) => void;
	readonly placeholder?: string;
}) {
	const actions = Composer.useActions<PasteChip>();
	const recall = Composer.useRecall(history);
	const touch = useTouch();
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const native = event.nativeEvent;
		// An input method's keys are its own (229: WebKit can deliver the one that ends a composition with `isComposing`
		// false), and an open list at the caret takes Enter first.
		if (native.isComposing || native.keyCode === 229 || event.defaultPrevented) return;
		if (listShows(event.currentTarget)) return;
		const queue = isKeyOf(Queue, event);
		// Not on a touch screen, where Enter adds a line and only the send button sends.
		if (queue || (!touch && isKeyOf(Send, event))) {
			event.preventDefault();
			sendAs(queue ? "followUp" : "steer");
		} else if (isKeyOf(NewLine, event)) {
			event.preventDefault();
			actions.insert("\n");
		} else if (native.key === "Enter" && !native.shiftKey && (native.metaKey || native.ctrlKey)) {
			// Elanor's own key (`submitShortcut`), held back: only the person's keys send.
			event.preventDefault();
		} else recall(event);
	};
	return (
		<Composer.Prompt aria-label={messages.message} data-message="" onKeyDown={onKeyDown} placeholder={placeholder} />
	);
});
