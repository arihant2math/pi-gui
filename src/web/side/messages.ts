// The side chat's texts.

import type { SideMode } from "../../protocol/session.ts";

/** The side chat's texts, by key. */
export const messages = {
	sideChat: "Side chat",
	openSideChat: "Open side chat",
	placeholder: "Ask on the side…",
	loading: "Loading the side chat…",
	notAvailable: "The side chat isn't available while the session is stopped.",

	/** An empty side chat, by what its thread reads of the main conversation. */
	empty: (mode: SideMode) =>
		mode === "tangent"
			? "Ask about anything else: this chat doesn't read the main conversation."
			: mode === "readonly"
				? "Ask about what Pi is doing without interrupting it: this chat reads files and changes nothing."
				: "Ask about what Pi is doing without interrupting it.",
	/** Beside a thread that isn't the usual kind. */
	modeNote: (mode: SideMode) =>
		mode === "tangent" ? "Doesn't read the main conversation" : mode === "readonly" ? "Changes no files" : undefined,

	handOver: "Hand over…",
	handOverTitle: "Hand over to the main conversation",
	/** What a hand-over does; `waits`: the main conversation is at work, and takes the message once that is over. */
	handOverText: (waits: boolean) =>
		waits
			? "Pi gets this chat as a message once its run ends. Here it starts over."
			: "Pi gets this chat as a message. Here it starts over.",
	instructions: "What Pi should do with it",
	instructionsPlaceholder: "What should Pi do with it? Optional",
	sendChat: "Send the chat",
	sendSummary: "Send a summary",

	startOver: "Start over…",
	startOverTitle: "Start the side chat over?",
	startOverText: "What was said here is dropped. The main conversation stays as it is.",
	startOverAct: "Start over",

	/** The slash commands, as the composer's list describes them. */
	btw: "Ask in the side chat",
	btwNew: "Start the side chat over, and ask",
	btwTangent: "Ask in a side chat that doesn't read this conversation",
	btwAsk: "Ask in a side chat that changes no files",
	btwClear: "Close the side chat and drop what was said",
	btwInject: "Hand the side chat over to this conversation",
	btwSummarize: "Hand a summary of the side chat over to this conversation",
	question: "[question]",
	handOverHint: "[what to do with it]",
};
