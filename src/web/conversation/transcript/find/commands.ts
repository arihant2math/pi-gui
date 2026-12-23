// The commands of finding one's way in a conversation: Find in conversation, and pi's two for jumping between the
// person's own messages, which carry pi's ids and its default keys, so pi's `keybindings.json` rebinds them.

import { SearchIcon } from "@earendil-works/elanor-icons-react/search";
import { defineCommand } from "../../../commands/commands.ts";
import { messages } from "../messages.ts";

/** Find in conversation: opens the field over the conversation the focus is in. */
export const FindInConversation = defineCommand({
	id: "conversation.find",
	title: messages.find,
	icon: SearchIcon,
	keys: ["mod+f"],
	searchTerms: ["Search"],
});

/** Previous message of yours: the one before the reader's place. pi's `tui.altScreen.previousPrompt`. */
export const PreviousPrompt = defineCommand({
	id: "tui.altScreen.previousPrompt",
	title: messages.previousPrompt,
	keys: ["ctrl+shift+up", "ctrl+up"],
});

/** Next message of yours: the one after the reader's place. pi's `tui.altScreen.nextPrompt`. */
export const NextPrompt = defineCommand({
	id: "tui.altScreen.nextPrompt",
	title: messages.nextPrompt,
	keys: ["ctrl+shift+down", "ctrl+down"],
});
