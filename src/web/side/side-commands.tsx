// The ways into the side chat from anywhere in a session: the command, and pi-btw's slash commands. `/btw <question>`
// opens the pane and asks; the others are that extension's variants: a fresh thread, one that doesn't read the main
// conversation, one that may only read files, and the two hand-overs.

import { ForumIcon } from "@earendil-works/elanor-icons-react/forum";
import { defineSessionBuiltin } from "../builtin/builtin.ts";
import type { SessionWorld } from "../builtin/world.ts";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { defineSlashCommand, type SlashCommand } from "../conversation/index.ts";
import { messages } from "./messages.ts";
import { type SideChat, shownSideChat, useShownSideChat, useSideChat } from "./side-chat.ts";

/** Open side chat: the pane, its composer taking the keys. Alt+/ is pi-btw's key for the same. */
export const OpenSideChat = defineCommand({
	id: "side.open",
	title: messages.openSideChat,
	icon: ForumIcon,
	keys: ["alt+/"],
	searchTerms: ["btw", "aside"],
});

/** Handles Open side chat while a session shows, and is where its slash commands act. */
function SideCommands({ world: { session } }: { world: SessionWorld }) {
	const chat = useSideChat(session);
	useShownSideChat(session, chat);
	useCommand(OpenSideChat, chat.open);
	return null;
}

defineSessionBuiltin({ view: SideCommands });

function slash(
	name: string,
	description: string,
	argumentHint: string | undefined,
	run: (chat: SideChat, args: string) => unknown,
): SlashCommand {
	return defineSlashCommand({
		name,
		description,
		argumentHint,
		run: (args, { session }) => {
			const chat = shownSideChat(session);
			return chat === undefined ? undefined : run(chat, args.trim());
		},
	});
}

const ask = (chat: SideChat, question: string) => (question === "" ? chat.open() : chat.ask("contextual", question));

slash("btw", messages.btw, messages.question, ask);
slash("side", messages.btw, messages.question, ask);
slash("btw:new", messages.btwNew, messages.question, (chat, question) => chat.ask("contextual", question, true));
slash("btw:tangent", messages.btwTangent, messages.question, (chat, question) => chat.ask("tangent", question));
slash("btw:ask", messages.btwAsk, messages.question, (chat, question) => chat.ask("readonly", question));
slash("btw:clear", messages.btwClear, undefined, (chat) => chat.clear());
slash("btw:inject", messages.btwInject, messages.handOverHint, (chat, instructions) =>
	chat.handOver(instructions, false),
);
slash("btw:summarize", messages.btwSummarize, messages.handOverHint, (chat, instructions) =>
	chat.handOver(instructions, true),
);
