// pi's `/share`: the session's HTML in a private GitHub gist that pi's viewer shows, made with the `gh` command on
// the machine. It says where the session is now, with the link to copy or open.

import { ShareIcon } from "@earendil-works/elanor-icons-react/share";
import { defineCommand } from "../commands/commands.ts";
import { notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";

defineSessionBuiltin({
	command: defineCommand({
		id: "share-session",
		title: messages.share,
		icon: ShareIcon,
		searchTerms: ["Gist", "Link"],
	}),
	slash: { name: "share", description: messages.shareSlash },
	offered: (world) => world.state()?.live === true,
	run: async ({ server, session }) => {
		notify("info", messages.sharing);
		const { url } = await server.call("session.share", { session });
		notify("info", messages.shared(url), {
			actions: [
				{ label: messages.copyLink, done: messages.done, run: () => navigator.clipboard.writeText(url) },
				{ label: messages.open, href: url },
			],
		});
	},
});
