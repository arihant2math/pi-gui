// The ask tool: one form of questions put to the person, held open until they send their answers or decline.

import { Type } from "typebox";
import type { FormQuestion } from "../../../protocol/session.ts";
import type { HostContext } from "../../feature.ts";
import { oneOf, type Tool, tool } from "./tool.ts";

const Option = Type.Union([
	Type.String(),
	Type.Object({
		label: Type.String({ description: "What the person picks, and what you get back." }),
		description: Type.Optional(Type.String({ description: "A line under the label: what picking it means." })),
	}),
]);

const Question = Type.Object({
	id: Type.Optional(
		Type.String({ description: "The key of its answer in `answers`. Left out: q1, q2, … in the questions' order." }),
	),
	question: Type.String({ description: "The question as the person reads it." }),
	kind: oneOf(["text", "choice"], "text: they type an answer. choice: they pick from `options`."),
	multiline: Type.Optional(Type.Boolean({ description: "text: a field of several lines. Default: one line." })),
	placeholder: Type.Optional(Type.String({ description: "text: an example shown in the empty field." })),
	options: Type.Optional(
		Type.Array(Option, { description: "choice: what can be picked, each a label or { label, description }." }),
	),
	multiple: Type.Optional(Type.Boolean({ description: "choice: several may be picked. Default: exactly one." })),
	allowOther: Type.Optional(
		Type.Boolean({ description: 'choice: add "Other", under which the person types an answer of their own.' }),
	),
});

/** The ask tool over a host's questions to the person. */
export function askTool(host: HostContext): Tool {
	return tool({
		name: "ask",
		description:
			'Ask the person one or several questions in one form and wait for the answers. Use it when you can\'t go on without a decision or a fact only they have, and ask everything you need at once. The person answers every question and sends the form, or declines it as a whole. Without `timeout` the call waits for them. Answers { status: "answered" | "declined" | "timed_out", answers }: `answers` holds, per question id, the text they typed, the label they picked, or an array of labels where several may be picked (what they typed under "Other" stands in place of a label); it is empty unless the status is "answered".',
		input: Type.Object({
			questions: Type.Array(Question, { minItems: 1 }),
			title: Type.Optional(Type.String({ description: "The form's heading, a few words. Default: Question." })),
			reason: Type.Optional(Type.String({ description: "One line under the heading: why you ask." })),
			timeout: Type.Optional(
				Type.Number({ exclusiveMinimum: 0, description: "Seconds after which the form closes by itself." }),
			),
		}),
		output: Type.Object({
			status: oneOf(["answered", "declined", "timed_out"]),
			answers: Type.Record(Type.String(), Type.Union([Type.String(), Type.Array(Type.String())])),
		}),
		waiting: "Waiting for an answer",
		run: async ({ questions, title, reason, timeout }, signal) => {
			const asked = questions.map((question, index): FormQuestion => {
				const id = question.id ?? `q${index + 1}`;
				if (question.kind === "text") {
					const { placeholder, multiline = false } = question;
					return { id, kind: "text", question: question.question, placeholder, multiline };
				}
				const options = (question.options ?? []).map((option) =>
					typeof option === "string"
						? { label: option, description: undefined }
						: { description: undefined, ...option },
				);
				const { multiple = false, allowOther = false } = question;
				if (options.length === 0 && !allowOther) throw new Error(`The choice "${id}" needs \`options\`.`);
				return { id, kind: "choice", question: question.question, options, multiple, allowOther };
			});
			if (new Set(asked.map((question) => question.id)).size !== asked.length)
				throw new Error("Two questions have the same id.");
			const deadline = timeout === undefined ? undefined : Date.now() + timeout * 1000;
			const response = await host.ask(
				{ kind: "form", title: title ?? (asked.length === 1 ? "Question" : "Questions"), reason, questions: asked },
				{ signal, timeout: timeout === undefined ? undefined : timeout * 1000 },
			);
			if (response.kind === "value")
				return { status: "answered" as const, answers: response.value as Record<string, string | string[]> };
			const timedOut = deadline !== undefined && Date.now() >= deadline;
			return { status: timedOut ? ("timed_out" as const) : ("declined" as const), answers: {} };
		},
	});
}
