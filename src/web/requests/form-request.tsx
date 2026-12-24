// A form of several questions: each keeps what the person enters, and Send answers once every question has an
// answer.

import { AnswerForm } from "./answer-form.tsx";
import type { KindProps } from "./answering.ts";
import { useEntered } from "./entered.ts";
import { type Drafts, draftOf, formAnswer } from "./form-answer.ts";
import { Question } from "./form-question.tsx";
import { messages } from "./messages.ts";

/** The questions of a `form` request, Decline and Send. */
export function FormRequest({ request, ...answering }: KindProps<"form">) {
	const [drafts, setDrafts] = useEntered<Drafts>(request.id, {});
	return (
		<AnswerForm
			{...answering}
			submit={{ label: messages.send, sending: messages.sending, value: formAnswer(request.questions, drafts) }}
		>
			{request.questions.map((question, index) => (
				<Question
					draft={draftOf(drafts, question.id)}
					first={index === 0}
					key={question.id}
					onChange={(draft) => setDrafts((now) => ({ ...now, [question.id]: draft }))}
					question={question}
				/>
			))}
		</AnswerForm>
	);
}
