// The composer's text field with its keys (after `onPromptKey` of Pi Roam's plugins/transcript/composer.tsx): Send
// and Queue send, New line breaks the line, the arrow keys on the first and last line recall what was sent. The keys
// are the person's to change; any other key goes on to Elanor's editor. The field's frame is here too.

import { Composer } from "@earendil-works/elanor-react";
import { type KeyboardEvent, memo, type ReactNode } from "react";
import { isImeKey } from "../../commands/key-events.ts";
import type { Message, PasteChip } from "./chips.tsx";
import { isKeyOf, NewLine, Queue, Send } from "./composer-keys.ts";
import { messages } from "./messages.ts";
import { type Behavior, isBash } from "./sending.ts";
import { useTouch } from "./touch.ts";

/** Whether what is written is the person's own command. */
export function bashMode(value: Message): boolean {
	return typeof value[0] === "string" && isBash(value[0]);
}

/** The field's frame, marked while what is written is the person's own command. */
export function Field({ children }: { children: ReactNode }) {
	const bash = Composer.useValue(bashMode);
	return (
		<Composer.InputGroup data-bash={bash ? "" : undefined} data-composer-field="">
			{children}
		</Composer.InputGroup>
	);
}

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
		// An input method's keys are its own, and an open list at the caret takes Enter first.
		if (isImeKey(native) || event.defaultPrevented) return;
		if (listShows(event.currentTarget)) return;
		const queue = isKeyOf(Queue, event);
		// Not on a touch screen, where Enter adds a line and only the send button sends.
		if (queue || (!touch && isKeyOf(Send, event))) {
			event.preventDefault();
			// A held key's repeats send nothing: it may have been pressed elsewhere, as in a question's card, which gives
			// the focus back here once answered.
			if (!event.repeat) sendAs(queue ? "followUp" : "steer");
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
