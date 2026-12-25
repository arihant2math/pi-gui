// From Pi Roam (apps/roam/plugins/things/request-card.tsx, `RequestActions` and `ResponseError`, and the form's frame
// of question-form.tsx): one form for every kind of request, its send a plain answer.
//
// The form of a request's card: the kind's fields, the words of a send that failed, then at the end side Decline,
// which answers `cancelled`, and the kind's own buttons. While an answer is on its way its button is pending and the others
// wait; a failed send keeps what was entered. Enter in a one-line field sends, and so does Mod+Enter anywhere. Held down,
// Enter sends once: its repeats may come from before the card, which takes the focus as the last question is answered.

import { Button, Form, Notice } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import type { UiResponse } from "../../protocol/session.ts";
import styles from "./answer-form.module.css";
import { type Answering, CANCELLED } from "./answering.ts";
import { messages } from "./messages.ts";

/** The form's own send: its button's word, its word while it sends, and what it answers (nothing yet: `undefined`). */
export interface Submit {
	label: string;
	sending: string;
	value: Extract<UiResponse, { kind: "value" }>["value"] | undefined;
}

/** A request's form (see the file's head): `actions` are buttons that answer by themselves; `decline` off leaves Decline out. */
export function AnswerForm({
	decline = true,
	submit,
	actions,
	children,
	sending,
	failed,
	onAnswer,
}: Answering & { decline?: boolean; submit?: Submit; actions?: ReactNode; children?: ReactNode }) {
	const value = submit?.value;
	return (
		<Form
			className={styles.form}
			onFormSubmit={() => {
				if (value !== undefined && sending === undefined) onAnswer({ kind: "value", value });
			}}
			onKeyDown={(event) => {
				if (event.key !== "Enter") return;
				const sends = event.metaKey || event.ctrlKey;
				// In a text area a held Enter goes on writing lines.
				if (!sends && (!event.repeat || event.target instanceof HTMLTextAreaElement)) return;
				event.preventDefault();
				if (!event.repeat) event.currentTarget.requestSubmit();
			}}
		>
			{children}
			{failed === undefined ? null : (
				<Notice.Root live={false} semantic="negative">
					<Notice.Icon />
					<Notice.Title role="alert">{failed}</Notice.Title>
				</Notice.Root>
			)}
			<div className={styles.actions}>
				{decline ? (
					<Button
						disabled={sending !== undefined}
						hierarchy="tertiary"
						onClick={() => onAnswer(CANCELLED)}
						pending={sending?.kind === "cancelled"}
					>
						{messages.decline}
					</Button>
				) : null}
				{actions}
				{submit === undefined ? null : (
					<Button
						disabled={value === undefined || sending !== undefined}
						pending={sending?.kind === "value"}
						type="submit"
					>
						{sending?.kind === "value" ? submit.sending : submit.label}
					</Button>
				)}
			</div>
		</Form>
	);
}
