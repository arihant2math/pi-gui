// pi's `/reload`: settings, extensions, skills, prompts, themes and context files read again for this session, and
// pi's key bindings for the page. pi refuses it during a run or a compaction, in its own words.

import { RefreshIcon } from "@earendil-works/elanor-icons-react/refresh";
import { defineCommand, setPiKeys } from "../commands/commands.ts";
import { notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";

defineSessionBuiltin({
	command: defineCommand({
		id: "reload-session",
		title: messages.reload,
		icon: RefreshIcon,
		searchTerms: ["Reload keybindings", "Reload extensions", "Reload themes"],
	}),
	slash: { name: "reload", description: messages.reloadSlash },
	offered: (world) => world.state()?.live === true,
	run: async ({ server, session }) => {
		await server.call("session.reload", { session });
		setPiKeys((await server.call("global.keybindings", null)).keys);
		notify("info", messages.reloaded);
	},
});
