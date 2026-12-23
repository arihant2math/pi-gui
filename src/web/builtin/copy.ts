// pi's `/copy` and its key: the last answer's text to the clipboard.

import { ContentCopyIcon } from "@earendil-works/elanor-icons-react/content-copy";
import { defineCommand } from "../commands/commands.ts";
import { branchOf } from "../conversation/index.ts";
import { notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { lastAnswerText } from "./last-answer.ts";
import { messages } from "./messages.ts";

defineSessionBuiltin({
	command: defineCommand({
		id: "app.message.copy",
		title: messages.copy,
		icon: ContentCopyIcon,
		searchTerms: ["Copy last message", "Copy reply"],
	}),
	slash: { name: "copy", description: messages.copySlash },
	run: async (world, _args, conversation) => {
		const state = world.state(conversation);
		const text = state === undefined ? undefined : lastAnswerText(branchOf(state.entries, state.leafId));
		if (text === undefined) throw new Error(messages.nothingToCopy);
		await navigator.clipboard.writeText(text);
		notify("info", messages.copied);
	},
});
