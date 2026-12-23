// pi's `/new`, `/resume` and `/quit`. A new session starts in the folder of the one showing; resuming is the command
// menu's session page; and since a browser tab has nothing to quit, `/quit` ends this session's process and goes to
// the start screen (the macOS app quits by its own menu).

import { ExitToAppIcon } from "@earendil-works/elanor-icons-react/exit-to-app";
import { NewSession } from "../app/app-commands.tsx";
import { hrefOf } from "../app/router.ts";
import { defineCommand } from "../commands/commands.ts";
import { openMenu } from "../commands/menu-store.ts";
import { switchSessionPage } from "../commands/pages/switch-session.tsx";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import type { SessionWorld } from "./world.ts";

/** The start screen with the session's folder chosen. */
function startHere({ router, state }: SessionWorld): void {
	router.go(hrefOf({ screen: "start", folder: state()?.cwd }));
}

defineSessionBuiltin({
	command: NewSession,
	slash: { name: "new", description: messages.newSlash },
	run: startHere,
});

defineSessionBuiltin({
	slash: { name: "resume", description: messages.resumeSlash },
	run: () => openMenu(switchSessionPage),
});

defineSessionBuiltin({
	command: defineCommand({
		id: "close-session",
		title: messages.closeSession,
		icon: ExitToAppIcon,
		searchTerms: ["Quit", "Exit"],
	}),
	slash: { name: "quit", description: messages.quitSlash },
	run: quit,
});

/** Ends the session's process and leaves for the start screen; the session stays in the list. */
export async function quit(world: SessionWorld): Promise<void> {
	// Gone from the screen first: the page then follows the session no longer, and its end is no failure to show.
	startHere(world);
	await world.server.call("sessions.stop", { session: world.session });
}
