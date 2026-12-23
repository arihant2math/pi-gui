// Keys of pi's that work in the message field without being commands here: Elanor's composer listens for them
// itself, so they stay as they are whatever `keybindings.json` says. Each names the pi action it stands for.

import { messages } from "./messages.ts";

/** A key that is no command: what it does, where it applies, and its keys as written. */
export interface FixedKey {
	id: string;
	title: string;
	description?: string;
	keys: string[];
}

/** The fixed keys, in the order listed. */
export const FIXED_KEYS: readonly FixedKey[] = [
	// tui.editor.cursorUp, tui.editor.cursorDown
	{ id: "recall-earlier", title: messages.earlierMessage, description: messages.onFirstLine, keys: ["up"] },
	{ id: "recall-later", title: messages.laterMessage, description: messages.onLastLine, keys: ["down"] },
	// tui.input.tab, tui.select.confirm
	{ id: "pick-suggestion", title: messages.pickSuggestion, keys: ["tab", "enter"] },
	// tui.select.cancel
	{ id: "close-suggestions", title: messages.closeSuggestions, keys: ["escape"] },
	// app.clipboard.pasteImage
	{ id: "paste-picture", title: messages.pastePicture, keys: ["mod+v"] },
];
