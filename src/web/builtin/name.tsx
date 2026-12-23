// pi's `/name`: with a name it names the session, alone it says the name. From the command menu, Rename session…
// asks for the name in a page of the menu.

import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { defineCommand } from "../commands/commands.ts";
import { MenuResult } from "../commands/menu-parts.tsx";
import { type MenuPageProps, openMenu } from "../commands/menu-store.ts";
import { messages as noticeMessages } from "../notices/messages.ts";
import { errorText, notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import type { SessionWorld } from "./world.ts";

const Rename = defineCommand({ id: "rename-session", title: messages.rename, icon: EditIcon, searchTerms: ["Name"] });

function setName({ server, session }: SessionWorld, name: string): Promise<null> {
	return server.call("session.setName", { session, name });
}

/** The page that asks for the name: what is typed, as the one row to pick. */
function namePage(world: SessionWorld) {
	return function NamePage({ query, close }: MenuPageProps) {
		const name = query.trim();
		if (name === "") return null;
		const pick = () => {
			close();
			setName(world, name).catch((error) =>
				notify("error", noticeMessages.failed(messages.rename, errorText(error))),
			);
		};
		return <MenuResult icon={EditIcon} onPick={pick} title={messages.nameIt(name)} value="name" />;
	};
}

defineSessionBuiltin({
	command: Rename,
	slash: { name: "name", description: messages.nameSlash, argumentHint: "[name]" },
	offered: (world) => world.state()?.live === true,
	run: (world, args) => {
		const now = world.state()?.session.name;
		if (args === undefined) {
			const page = { title: messages.nameChip, placeholder: messages.namePlaceholder, component: namePage(world) };
			openMenu(page, now ?? "");
		} else if (args !== "") return setName(world, args);
		// Typed alone, as in pi: it says the name.
		else notify("info", now === undefined ? messages.noName : messages.nameIs(now));
	},
});
