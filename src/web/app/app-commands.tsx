// The commands of the page itself, handled for its life: New session, Switch session…, Open settings; and pi's
// `keybindings.json`, read once and again whenever it changes.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { SettingsIcon } from "@earendil-works/elanor-icons-react/settings";
import { useEffect } from "react";
import { defineCommand, setPiKeys, useCommand } from "../commands/commands.ts";
import { openMenu } from "../commands/menu-store.ts";
import { SwitchSession, switchSessionPage } from "../commands/pages/switch-session.tsx";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import { hrefOf, SETTINGS_START, useRouter } from "./router.ts";

/** New session: the start screen. pi's `/new`, so it takes that action's keys. */
export const NewSession = defineCommand({ id: "app.session.new", title: messages.newSession, icon: AddIcon });

/** Open settings: the settings modal over the screen showing. */
export const OpenSettings = defineCommand({
	id: "open-settings",
	title: messages.openSettings,
	icon: SettingsIcon,
	searchTerms: ["Preferences"],
});

/** Handles the page's own commands and keeps pi's keys current. Mount it once. */
export function AppCommands() {
	const router = useRouter();
	const server = useServer();
	useCommand(NewSession, () => router.go(hrefOf({ screen: "start" })));
	useCommand(SwitchSession, () => openMenu(switchSessionPage));
	useCommand(OpenSettings, () => router.go(hrefOf(router.place().route, SETTINGS_START)));
	useEffect(() => {
		// Without pi's keys the commands keep their defaults: nothing to say to the person.
		const read = () =>
			server.call("global.keybindings", null).then(
				({ keys }) => setPiKeys(keys),
				() => {},
			);
		read();
		return server.on("global.changed", ({ what }) => {
			if (what === "keybindings") read();
		});
	}, [server]);
	return null;
}
