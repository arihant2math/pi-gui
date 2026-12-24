// From Pi Roam (apps/roam/plugins/things/question-form.tsx): its text area and its radio group in a fieldset, here one
// question among several, with a one-line field, a choice of several, and "Other".
//
// One question of a form: its words over a field for a text, or over the options of a choice. "Other" is a choice
// that shows a field of its own for the answer.

import {
	Checkbox,
	Field,
	Fieldset,
	Input,
	Radio,
	SelectionControlAndLabel,
	TextArea,
} from "@earendil-works/elanor-react";
import type { FormQuestion } from "../../protocol/session.ts";
import { type Draft, OTHER, optionValue } from "./form-answer.ts";
import styles from "./form-question.module.css";
import { messages } from "./messages.ts";

type Props<K extends FormQuestion["kind"]> = {
	question: Extract<FormQuestion, { kind: K }>;
	draft: Draft;
	onChange(draft: Draft): void;
};

/** A form's question over its `draft`; `first` marks a text field as the one the card focuses. */
export function Question({ question, first, ...rest }: Props<FormQuestion["kind"]> & { first: boolean }) {
	return question.kind === "text" ? (
		<TextQuestion first={first} question={question} {...rest} />
	) : (
		<ChoiceQuestion question={question} {...rest} />
	);
}

function TextQuestion({ question, draft, onChange, first }: Props<"text"> & { first: boolean }) {
	const field = {
		"data-request-focus": first ? "" : undefined,
		onValueChange: (text: string) => onChange({ ...draft, text }),
		placeholder: question.placeholder,
		value: draft.text,
	};
	return (
		<Field.Root>
			<Field.Label>{question.question}</Field.Label>
			{question.multiline ? <TextArea rows={3} {...field} /> : <Input {...field} />}
		</Field.Root>
	);
}

function ChoiceQuestion({ question, draft, onChange }: Props<"choice">) {
	const group = question.multiple ? (
		<Checkbox.Group onValueChange={(chosen) => onChange({ ...draft, chosen })} value={[...draft.chosen]} />
	) : (
		<Radio.Group
			// An arrow key at the end of the text under "Other" stays the field's: the group would choose another option by it.
			onKeyDown={(event) => {
				if (event.target instanceof HTMLInputElement) event.preventBaseUIHandler();
			}}
			onValueChange={(value: string) => onChange({ ...draft, chosen: [value] })}
			value={draft.chosen[0] ?? ""}
		/>
	);
	const control = (value: string) =>
		question.multiple ? (
			<Checkbox.Root value={value}>
				<Checkbox.Indicator />
			</Checkbox.Root>
		) : (
			<Radio.Root value={value}>
				<Radio.Indicator />
			</Radio.Root>
		);
	return (
		<Fieldset.Root render={group}>
			<Fieldset.Legend>{question.question}</Fieldset.Legend>
			<div className={styles.options}>
				{question.options.map((option, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: two options may read the same, and the list never reorders.
					<SelectionControlAndLabel control={control(optionValue(index))} key={index}>
						{option.label}
						{option.description === undefined ? null : (
							<span className={styles.description}>{option.description}</span>
						)}
					</SelectionControlAndLabel>
				))}
				{question.allowOther ? (
					<SelectionControlAndLabel control={control(OTHER)}>{messages.other}</SelectionControlAndLabel>
				) : null}
				{draft.chosen.includes(OTHER) ? (
					<Input
						aria-label={messages.otherAnswer}
						className={styles.other}
						onValueChange={(text) => onChange({ ...draft, text })}
						placeholder={messages.otherAnswer}
						ref={focusShown}
						value={draft.text}
					/>
				) : null}
			</div>
		</Fieldset.Root>
	);
}

/**
 * "Other" was chosen to write an answer: its field takes the focus as it shows. In a card that appears with "Other"
 * chosen before, the focus isn't inside yet, and where it goes is the card's to say.
 */
function focusShown(field: HTMLInputElement | null): void {
	if (field?.closest("[data-request-card]")?.contains(document.activeElement)) field.focus();
}
