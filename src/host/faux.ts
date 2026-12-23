// A scripted model for tests: when `PI_GUI_FAUX` names a JSON file, the host answers from that file instead of a
// provider. The file is data, `{ "tokensPerSecond"?: number, "replies": [{ "content", "stopReason"?, "errorMessage"? }] }`,
// each reply's content being pi's own text, thinking and toolCall blocks.

import { readFileSync } from "node:fs";
import {
	type AssistantMessage,
	type FauxContentBlock,
	type FauxProviderHandle,
	fauxAssistantMessage,
	fauxProvider,
	type Model,
} from "@earendil-works/pi-ai";
import type { ExtensionFactory } from "@earendil-works/pi-coding-agent";

interface Script {
	tokensPerSecond?: number;
	replies: { content: FauxContentBlock[]; stopReason?: AssistantMessage["stopReason"]; errorMessage?: string }[];
}

let handle: FauxProviderHandle | undefined;

/**
 * The scripted model and the extension that registers its provider, if this process was started with a script. The
 * replies are used up in order, once, however many sessions the process goes through.
 */
export function scriptedModel(): { model: Model<string>; extension: ExtensionFactory } | undefined {
	const file = process.env.PI_GUI_FAUX;
	if (!file) return undefined;
	if (!handle) {
		const script: Script = JSON.parse(readFileSync(file, "utf8"));
		handle = fauxProvider({
			provider: "faux",
			models: [{ id: "faux-1", reasoning: true, input: ["text", "image"] }],
			tokensPerSecond: script.tokensPerSecond,
		});
		handle.setResponses(
			script.replies.map(({ content, stopReason, errorMessage }) =>
				fauxAssistantMessage(content, { stopReason, errorMessage }),
			),
		);
	}
	const { provider } = handle;
	return { model: handle.getModel(), extension: (pi) => pi.registerProvider(provider) };
}
