// One line of text asked for: the card's question names the field; a secret one hides what is typed.

import { Input } from "@earendil-works/elanor-react";
import { AnswerForm } from "./answer-form.tsx";
import type { KindProps } from "./answering.ts";
import { useEntered } from "./entered.ts";
import { messages } from "./messages.ts";

/** The field of an `input` request, Decline and Send. */
export function InputRequest({ request, ...answering }: KindProps<"input">) {
	// A secret is kept nowhere but in its field.
	const [text, setText] = useEntered(request.secret ? undefined : request.id, "");
	return (
		<AnswerForm {...answering} submit={{ label: messages.send, sending: messages.sending, value: text }}>
			<Input
				aria-label={request.title}
				autoCapitalize="none"
				autoComplete="off"
				data-request-focus=""
				onValueChange={setText}
				placeholder={request.placeholder}
				spellCheck={false}
				type={request.secret ? "password" : "text"}
				value={text}
			/>
		</AnswerForm>
	);
}
