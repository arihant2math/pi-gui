// The command menu's state: whether it is open, and the page it shows. A page is what a command ending in "…" opens
// inside the menu to ask for more: a list of its own under the field, its title a chip in the field. One menu per
// page, so the state is the module's; anything opens the menu with `openMenu`.

import { type ComponentType, useSyncExternalStore } from "react";
import { type Scope, scopeChain } from "./scope.ts";

/** A page inside the command menu. Adding one is a file declaring it, and a command whose handler opens it. */
export interface MenuPage {
	/** What it picks, shown as a chip in the field: "Session", "Folder", "Model". */
	title: string;
	/** The field's placeholder while the page shows. */
	placeholder: string;
	/**
	 * Keys the page takes besides Enter, said at the menu's foot: Tab "to go into the folder". `key` is the key as
	 * people read it (`keyCaps`, `commandKeys`); a hint with `row` shows only while a row Tab goes on from is
	 * listed, one with `link` only while a row that goes to a place in the app is (a session to rename).
	 */
	hints?: { key: string; does: string; row?: boolean; link?: boolean }[];
	/** Controls of the page's own between the field and the results: how a list is narrowed and ordered. */
	tools?: ComponentType;
	/** Draws the page's results (`MenuResult` rows and `MenuMessage`) for what is typed. */
	component: ComponentType<MenuPageProps>;
}

/** What a menu page's component is given. */
export interface MenuPageProps {
	/** What is typed in the field. */
	query: string;
	/** Write the field: a folder picker continues into a folder by setting it. */
	setQuery(query: string): void;
	/** Close the menu: after a pick. */
	close(): void;
}

/** The menu's state. */
export interface MenuState {
	open: boolean;
	page: MenuPage | undefined;
	/** What the field starts with. */
	query: string;
	/** Where commands are looked for: the scopes around what had the focus when the menu opened. */
	chain: (Scope | undefined)[];
}

let state: MenuState = { open: false, page: undefined, query: "", chain: [undefined] };
const listeners = new Set<() => void>();

function set(next: MenuState): void {
	state = next;
	for (const changed of listeners) changed();
}

/** Open the command menu: on its list of commands, or on `page`, its field holding `query`. Open already, it turns to `page`. */
export function openMenu(page?: MenuPage, query = ""): void {
	// Open already, the focus is in the menu: the commands stay those of where it was before.
	const chain = state.open ? state.chain : scopeChain(document.activeElement);
	set({ open: true, page, query, chain });
}

/** Close the command menu. */
export function closeMenu(): void {
	if (state.open) set({ ...state, open: false, page: undefined });
}

/**
 * Close the command menu, then `run` what was picked in it. A page that opens is the same menu turned to it: its
 * commands stay those of where the focus was before the menu.
 */
export function closeMenuFor(run: () => void): void {
	const { chain } = state;
	closeMenu();
	run();
	if (state.open) set({ ...state, chain });
}

/** Back from a page to the list of commands. */
export function leaveMenuPage(): void {
	set({ ...state, page: undefined, query: "" });
}

/** The menu's state, followed. */
export function useMenuState(): MenuState {
	return useSyncExternalStore(
		(changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		() => state,
	);
}
