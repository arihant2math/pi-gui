// pi's `/session`: opens the Session info pane beside the conversation.

import { InfoIcon } from "@earendil-works/elanor-icons-react/info";
import { defineCommand } from "../commands/commands.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";

/** Show session info: opens the pane. */
export const ShowInfo = defineCommand({
	id: "session-info",
	title: messages.info,
	icon: InfoIcon,
	searchTerms: ["Statistics", "Tokens", "Cost", "Usage", "Session file"],
});

defineSessionBuiltin({
	command: ShowInfo,
	slash: { name: "session", description: messages.infoSlash },
	run: ({ panes }) => panes.open("info"),
});
