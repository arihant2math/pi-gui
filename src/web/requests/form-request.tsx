// A form of several questions: each keeps what the person enters, and Send answers once every question has an
// answer. Its cancelling button reads Decline: the agent asked, and the person may not want to say.

import { useState } from "react";
import { AnswerForm } from "./answer-form.tsx";
import type { KindProps } from "./answering.ts";
import { type Drafts, draftOf, formAnswer } from "./form-answer.ts";
import { Question } from "./form-question.tsx";
import { messages } from "./messages.ts";

/** The questions of a `form` request, Decline and Send. */
export function FormRequest({ request, ...answering }: KindProps<"form">) {
	const [drafts, setDrafts] = useState<Drafts>({});
	return (
		<AnswerForm
			{...answering}
			cancel={messages.decline}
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
