// pi's `/debug`: the session's messages written to the debug log in pi's folder, to look at or send along when
// something is wrong with a conversation.

import { BugReportIcon } from "@earendil-works/elanor-icons-react/bug-report";
import { defineCommand } from "../commands/commands.ts";
import { notify } from "../notices/notices.ts";
import { shortPath } from "../stores/info.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";

defineSessionBuiltin({
	command: defineCommand({ id: "debug-log", title: messages.debug, icon: BugReportIcon }),
	slash: { name: "debug", description: messages.debugSlash },
	offered: (world) => world.state()?.live === true,
	run: async (world) => {
		const { path } = await world.server.call("session.debugLog", { session: world.session });
		notify("info", messages.debugWritten(shortPath(path, world.home())), {
			actions: [{ label: messages.copyPath, done: messages.done, run: () => navigator.clipboard.writeText(path) }],
		});
	},
});
