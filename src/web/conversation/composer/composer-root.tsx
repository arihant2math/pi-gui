// The composer's root over a draft (after `DraftRoot` of Pi Roam's plugins/transcript/composer.tsx): Elanor's
// `Composer.Root` holding the draft's words and paste chips. Memoized, and the only part that follows the draft:
// typing renders it and the prompt, never `children`.

import { Composer, type ComposerActions, type ComposerSubmitDetails } from "@earendil-works/elanor-react";
import { memo, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { usePlace } from "../../app/router.ts";
import { type Stored, useStored } from "../../kit/stored.ts";
import { type Message, type PasteChip, pastedValue, renderChip, toText } from "./chips.tsx";
import { messages } from "./messages.ts";
import { isTouch } from "./touch.ts";

/** Focuses the text with the caret at its end, in view: Elanor's `focus` leaves a text longer than the field unscrolled. */
export function focusEnd(actions: ComposerActions<PasteChip> | null): void {
	actions?.focus({ at: "end" });
	const text = document.activeElement;
	// Something over the page may have kept the focus.
	if (!text?.matches("[data-message]")) return;
	let scroller = text.parentElement;
	while (scroller !== null && !/auto|scroll/.test(getComputedStyle(scroller).overflowY))
		scroller = scroller.parentElement;
	if (scroller !== null) scroller.scrollTop = scroller.scrollHeight;
}

/** The composer's root over `draft`; `historyKey` names the draft, so each has its own undo history. */
export const ComposerRoot = memo(function ComposerRoot(props: {
	readonly draft: Stored<Message>;
	readonly historyKey: string;
	/** Whether a request waits over the composer's session, which keeps the focus from it. */
	readonly behindRequest?: boolean;
	readonly actions: RefObject<ComposerActions<PasteChip> | null>;
	readonly onSubmit: (message: Message, details: ComposerSubmitDetails) => void;
	/** Takes files pasted, picked, dropped on the field or handed over by the conversation's view. */
	readonly onAttach: (files: File[]) => void;
	readonly children: ReactNode;
}) {
	const { actions, behindRequest = false } = props;
	const [value, setValue] = useStored(props.draft);
	// Settings open as the composer comes (a reload, a link to a section) keep the focus: it comes here as they close.
	const behindSettings = usePlace().settings !== undefined;
	// So does a request that waits as the composer comes, unless the person has moved the focus elsewhere since.
	const [before] = useState(() => document.activeElement);
	const waited = useRef(false);
	const came = useRef(false);
	useEffect(() => {
		if (behindRequest) waited.current = true;
		if (behindSettings || behindRequest || came.current) return;
		came.current = true; // Focused once, when the composer comes.
		// Never raise a touch keyboard unasked or interrupt a field the person focused while the conversation opened.
		const now = document.activeElement;
		if (isTouch() || now?.matches('input, textarea, [aria-busy="true"]')) return;
		if (waited.current && now !== document.body && now !== before) return;
		focusEnd(actions.current);
	}, [behindSettings, behindRequest, before, actions]);
	return (
		<Composer.Root<PasteChip>
			actionsRef={actions}
			// Backspace selects a paste first: it is costly to lose.
			chipDeletion="select"
			getChipDescription={() => messages.pastedText}
			getChipRemovedMessage={(chip) => messages.chipRemoved(chip.label)}
			getChipSelectedMessage={(chip, key) => messages.chipSelected(chip.label, key)}
			getPastedValue={pastedValue}
			historyKey={props.historyKey}
			onAttach={props.onAttach}
			onSubmit={props.onSubmit}
			onValueChange={setValue}
			renderChip={renderChip}
			// Elanor's own key, which the field holds back unless it is Send or Queue (`usePromptKeys`): Enter adds a line
			// unless the person's Send is Enter.
			submitShortcut="mod-enter"
			toText={toText}
			value={value}
		>
			{props.children}
		</Composer.Root>
	);
});
