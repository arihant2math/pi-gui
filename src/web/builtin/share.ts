// pi's `/share`: the session on a page of its own, on Radius or in a secret GitHub gist, as pi's setting says or as
// typed (`/share gist`). It says where the session is now and who can open it, with the link to copy or open.

import { ShareIcon } from "@earendil-works/elanor-icons-react/share";
import type { ShareDestination } from "../../protocol/methods.ts";
import { defineCommand } from "../commands/commands.ts";
import { notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";

const DESTINATIONS: { value: ShareDestination; description: string }[] = [
	{ value: "radius", description: messages.shareRadius },
	{ value: "gist", description: messages.shareGist },
];

defineSessionBuiltin({
	command: defineCommand({
		id: "share-session",
		title: messages.share,
		icon: ShareIcon,
		searchTerms: ["Radius", "Gist", "Link"],
	}),
	slash: {
		name: "share",
		description: messages.shareSlash,
		argumentHint: "[radius|gist]",
		complete: (prefix) => DESTINATIONS.filter(({ value }) => value.startsWith(prefix.toLowerCase())),
	},
	offered: (world) => world.state()?.live === true,
	run: async ({ server, session }, args) => {
		const typed = DESTINATIONS.find(({ value }) => value === args?.toLowerCase());
		if (args && typed === undefined) throw new Error(messages.noSuchDestination(args));
		notify("info", messages.sharing);
		const { url, destination } = await server.call("session.share", { session, destination: typed?.value });
		notify("info", messages.shared[destination](url), {
			actions: [
				{ label: messages.copyLink, done: messages.done, run: () => navigator.clipboard.writeText(url) },
				{ label: messages.open, href: url },
			],
		});
	},
});
