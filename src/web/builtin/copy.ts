// pi's `/copy` and its key: the last answer's text to the clipboard. The key and the menu copy the main conversation's
// from any pane of the session but the side chat, which handles the command itself, for its own.

import { ContentCopyIcon } from "@earendil-works/elanor-icons-react/content-copy";
import { defineCommand, useCommand } from "../commands/commands.ts";
import {
	branchOf,
	type ConversationHandlersProps,
	type ConversationState,
	defineConversationHandlers,
	useConversationPlace,
} from "../conversation/index.ts";
import { notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { lastAnswerText } from "./last-answer.ts";
import { messages } from "./messages.ts";

const CopyAnswer = defineCommand({
	id: "app.message.copy",
	title: messages.copy,
	icon: ContentCopyIcon,
	searchTerms: ["Copy last message", "Copy reply"],
});

async function copyAnswer(state: ConversationState | undefined): Promise<void> {
	const text = state === undefined ? undefined : lastAnswerText(branchOf(state.entries, state.leafId));
	if (text === undefined) throw new Error(messages.nothingToCopy);
	await navigator.clipboard.writeText(text);
	notify("info", messages.copied);
}

defineSessionBuiltin({
	command: CopyAnswer,
	slash: { name: "copy", description: messages.copySlash },
	run: (world, _args, conversation) => copyAnswer(world.state(conversation)),
});

/** The command where the focus is in another conversation than the main one: for the last answer there. */
function CopyOwnAnswer({ state }: ConversationHandlersProps) {
	const { conversation } = useConversationPlace();
	useCommand(CopyAnswer, conversation === "main" ? undefined : () => copyAnswer(state));
	return null;
}

defineConversationHandlers(CopyOwnAnswer);
