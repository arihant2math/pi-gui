// The command menu's fixtures: its first page, and its pages (the session search, the folder picker).

import { useEffect } from "react";
import { App } from "../app/app.tsx";
import { defineFixture } from "../fixtures/fixtures.ts";
import { fewProjects } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { BASE } from "../rail/fixtures.tsx";
import { folderPage } from "../start/folder-page.tsx";
import { type MenuPage, openMenu } from "./menu-store.ts";
import { switchSessionPage } from "./pages/switch-session.tsx";

/** pi's keys for the session search, as its defaults have them. */
const SESSION_KEYS = {
	"app.session.rename": ["ctrl+r"],
	"app.session.delete": ["ctrl+d"],
	"app.session.deleteNoninvasive": ["ctrl+backspace"],
};

/** Opens the menu once the page is drawn, on `page` with `query` in its field. */
function Open({ page, query }: { page?: MenuPage; query?: string }) {
	useEffect(() => openMenu(page, query), [page, query]);
	return null;
}

function menu(id: string, page?: MenuPage, query?: string) {
	defineFixture({
		id: `command menu/${id}`,
		render: () => (
			<FixtureWorld
				answers={{
					...BASE,
					"sessions.list": () => fewProjects(),
					"global.keybindings": () => ({ keys: SESSION_KEYS, error: undefined }),
				}}
				href="/?folder=/Users/ann/code/webshop"
			>
				<App />
				<Open page={page} query={query} />
			</FixtureWorld>
		),
	});
}

menu("commands and sessions");
menu("typed", undefined, "fix");
menu("nothing found", undefined, "zzzz");
menu("switch session", switchSessionPage);
menu("switch session, searched", switchSessionPage, "cart");
menu("change folder", folderPage);
menu("change folder, a path", folderPage, "~/co");
