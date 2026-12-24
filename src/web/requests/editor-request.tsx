// Several lines of text to edit: the agent's text in the code font, as it gave it, saved back as the person left it.

import { TextArea } from "@earendil-works/elanor-react";
import { AnswerForm } from "./answer-form.tsx";
import type { KindProps } from "./answering.ts";
import { useEntered } from "./entered.ts";
import { messages } from "./messages.ts";

/** The text of an `editor` request, Decline and Save. */
export function EditorRequest({ request, ...answering }: KindProps<"editor">) {
	const [text, setText] = useEntered(request.id, request.prefill);
	return (
		<AnswerForm {...answering} submit={{ label: messages.save, sending: messages.saving, value: text }}>
			<TextArea
				aria-label={request.title}
				autoCapitalize="none"
				autoCorrect="off"
				data-request-focus=""
				monospace
				onValueChange={setText}
				rows={10}
				spellCheck={false}
				value={text}
			/>
		</AnswerForm>
	);
}
