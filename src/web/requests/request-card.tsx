// From Pi Roam (apps/roam/plugins/things/request-card.tsx): the card's order (the question, the line under it, the
// form) is kept; the request is pi's `UiRequest`, drawn only while it waits, so the status chip, the settled lines and
// the role and elevation requests are gone, and the card is the sheet's dialog itself.
//
// A waiting request's card: the question as its title, at the head's end how many wait and how long it stays open,
// the lines under the question, then the kind's own part. It takes the focus as it appears, or once the person is done
// with what they are at outside the session (take-focus.ts): its text field where the kind has one, else the card
// itself, so that no key meant for the conversation answers. Nor does a click meant for what stood there before, such
// as the second of a double-click on the last question (own-clicks.ts). Escape answers `cancelled`; held down since it
// closed what lay over the card, it doesn't. The notices stand above the card from the moment it shows.

import { Heading } from "@earendil-works/elanor-react";
import { type ReactNode, use, useCallback, useId, useState } from "react";
import type { UiRequest } from "../../protocol/session.ts";
import { isImeKey } from "../commands/key-events.ts";
import { holdRootSize } from "../kit/index.ts";
import { TrustRequest } from "../trust/trust-request.tsx";
import { type Answering, CANCELLED } from "./answering.ts";
import { ConfirmRequest } from "./confirm-request.tsx";
import { Countdown } from "./countdown.tsx";
import { EditorRequest } from "./editor-request.tsx";
import { FormRequest } from "./form-request.tsx";
import { InputRequest } from "./input-request.tsx";
import { messages } from "./messages.ts";
import { OwnClicks } from "./own-clicks.ts";
import styles from "./request-card.module.css";
import { requestWords } from "./request-words.ts";
import { SelectRequest } from "./select-request.tsx";
import { SheetFocus } from "./sheet.tsx";

/** The card of `request`, the first of `count` that wait (see the file's head). */
export function RequestCard({ request, count, ...answering }: Answering & { request: UiRequest; count: number }) {
	const title = useId();
	const lines = useId();
	const { question, detail } = requestWords(request);
	const [clicks] = useState(() => new OwnClicks(performance.now()));
	const focusIn = use(SheetFocus);
	const appear = useCallback(
		(card: HTMLElement | null) => {
			if (card === null) return;
			const endWait = focusIn(card);
			const endRoom = holdRoom(card);
			return () => {
				endWait?.();
				endRoom();
			};
		},
		[focusIn],
	);
	return (
		<div
			aria-describedby={detail === undefined ? undefined : lines}
			aria-labelledby={title}
			className={styles.card}
			data-request-card={request.kind}
			onClickCapture={(event) => {
				if (clicks.has(event)) return;
				event.preventDefault();
				event.stopPropagation();
			}}
			onKeyDown={(event) => {
				if (event.key !== "Escape" || event.defaultPrevented || isImeKey(event.nativeEvent)) return;
				event.preventDefault();
				if (answering.sending === undefined && !event.repeat) answering.onAnswer(CANCELLED);
			}}
			onMouseDownCapture={(event) => clicks.pressed(event)}
			ref={appear}
			role="dialog"
			tabIndex={-1}
		>
			<header className={styles.words}>
				<div className={styles.head}>
					<Heading className={styles.question} id={title} level={2}>
						{question}
					</Heading>
					{count > 1 || request.timeoutAt !== undefined ? (
						<p className={styles.aside}>
							{count > 1 ? <span>{messages.position(1, count)}</span> : null}
							{request.timeoutAt === undefined ? null : <Countdown timeoutAt={request.timeoutAt} />}
						</p>
					) : null}
				</div>
				{detail === undefined ? null : (
					<p className={styles.detail} id={lines}>
						{detail}
					</p>
				)}
			</header>
			<Kind request={request} {...answering} />
		</div>
	);
}

/**
 * While `card` shows, `--request-block-size` is what it takes of the window's bottom, which the notices stand clear of,
 * whether or not it has the focus yet. The function returned ends it.
 */
function holdRoom(card: HTMLElement): () => void {
	return holdRootSize(
		"--request-block-size",
		card,
		() => document.documentElement.clientHeight - card.getBoundingClientRect().top,
	);
}

/** The part of the card a request's kind draws: its fields and its buttons. */
function Kind({ request, ...answering }: Answering & { request: UiRequest }): ReactNode {
	switch (request.kind) {
		case "select":
			// The question whether to trust a folder has words of its own for pi's answers.
			if (request.trust !== undefined)
				return <TrustRequest options={request.options} trust={request.trust} {...answering} />;
			return <SelectRequest request={request} {...answering} />;
		case "confirm":
			return <ConfirmRequest {...answering} />;
		case "input":
			return <InputRequest request={request} {...answering} />;
		case "editor":
			return <EditorRequest request={request} {...answering} />;
		case "form":
			return <FormRequest request={request} {...answering} />;
	}
}
