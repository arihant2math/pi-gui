// The side chat ("btw"): a second conversation beside the main one, built in. See `side-chat.ts`.

import type { Feature, HostContext } from "../../feature.ts";
import { SideChat } from "./side-chat.ts";

const chats = new WeakMap<HostContext, SideChat>();

/** The side chat of `host`, made when first asked for. */
function chatOf(host: HostContext): SideChat {
	let chat = chats.get(host);
	if (!chat) {
		chat = new SideChat(host);
		chats.set(host, chat);
	}
	return chat;
}

/** The side chat as a feature of the host: the conversation `side`, and the two methods that are its own. */
export const btw: Feature = {
	name: "btw",
	title: "Side chat",
	extension: (host) => chatOf(host).extension,
	methods: (host) => ({
		"session.sideHandoff": async ({ instructions, summarize = false }) => {
			await chatOf(host).handOff(instructions, summarize);
			return null;
		},
		"session.sideReset": ({ mode = "contextual" }) => {
			chatOf(host).reset(mode);
			return null;
		},
	}),
	changed: (host) => chatOf(host).sync(),
};
