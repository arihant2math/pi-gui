// A scripted model for tests: when `PI_GUI_FAUX` names a JSON file, the host answers from that file instead of a
// provider. The file is data, `{ "tokensPerSecond"?: number, "replies": [{ "content", "stopReason"?, "errorMessage"? }] }`,
// each reply's content being pi's own text, thinking and toolCall blocks. With `"record": <file>` every request's
// context is appended to that file, one JSON line each, for a test to read what a model was sent.
//
// A subagent's host has the same file, so it answers from `"subagents"` instead: `{ "<message>": [replies] }`, the
// replies to the message the subagent was last given, in order.

import { appendFileSync, readFileSync } from "node:fs";
import {
	type AssistantMessage,
	type FauxContentBlock,
	type FauxProviderHandle,
	type FauxResponseFactory,
	fauxAssistantMessage,
	fauxProvider,
	type Model,
} from "@earendil-works/pi-ai";
import type { ExtensionFactory } from "@earendil-works/pi-coding-agent";

interface Reply {
	content: FauxContentBlock[];
	stopReason?: AssistantMessage["stopReason"];
	errorMessage?: string;
}

interface Script {
	tokensPerSecond?: number;
	record?: string;
	replies: Reply[];
	subagents?: Record<string, Reply[]>;
}

/** A subagent's answers: at every request, the reply its script has for the last message and the turn after it. */
function subagentReplies(script: Script, more: (step: FauxResponseFactory) => void): FauxResponseFactory {
	const step: FauxResponseFactory = ({ messages }) => {
		more(step);
		const asked = messages.findLastIndex((message) => message.role === "user");
		const { content } = messages[asked] ?? { content: "" };
		const text =
			typeof content === "string" ? content : content.map((part) => ("text" in part ? part.text : "")).join("");
		const turn = messages.slice(asked + 1).filter((message) => message.role === "assistant").length;
		const reply = script.subagents?.[text]?.[turn] ?? {
			content: [],
			stopReason: "error",
			errorMessage: `No scripted reply to "${text}".`,
		};
		return fauxAssistantMessage(reply.content, { stopReason: reply.stopReason, errorMessage: reply.errorMessage });
	};
	return step;
}

let handle: FauxProviderHandle | undefined;

/**
 * The scripted model and the extension that registers its provider, if this process was started with a script. The
 * replies are used up in order, once, however many sessions the process goes through. `subagent`: whether this is a
 * subagent's host.
 */
export function scriptedModel(subagent: boolean): { model: Model<string>; extension: ExtensionFactory } | undefined {
	const file = process.env.PI_GUI_FAUX;
	if (!file) return undefined;
	if (!handle) {
		const script: Script = JSON.parse(readFileSync(file, "utf8"));
		handle = fauxProvider({
			provider: "faux",
			// The second model is there to switch to; it neither thinks nor reads pictures.
			models: [
				{ id: "faux-1", reasoning: true, input: ["text", "image"] },
				{ id: "faux-2", reasoning: false, input: ["text"] },
			],
			tokensPerSecond: script.tokensPerSecond,
		});
		const { record } = script;
		handle.setResponses(
			script.replies.map(({ content, stopReason, errorMessage }) => {
				const reply = fauxAssistantMessage(content, { stopReason, errorMessage });
				if (!record) return reply;
				return (context) => {
					appendFileSync(record, `${JSON.stringify(context)}\n`);
					return reply;
				};
			}),
		);
		const { appendResponses } = handle;
		if (subagent) handle.setResponses([subagentReplies(script, (step) => appendResponses([step]))]);
	}
	const { provider } = handle;
	return { model: handle.getModel(), extension: (pi) => pi.registerProvider(provider) };
}
