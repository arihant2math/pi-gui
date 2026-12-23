// Where the page is: the start screen (`/`, with `?folder=<path>` once a folder is chosen), a session (`/s/<id>`), and
// over either the settings modal (`?settings=<section>`). The address is the state: Back and Forward move through it and a reload lands where it
// was. Views read the place from context, so the fixture page gives them one that never touches the address bar.

import { createContext, type MouseEvent, use, useSyncExternalStore } from "react";

/** The screen an address shows. */
export type Route =
	| { screen: "start"; folder?: string }
	| { screen: "session"; session: string }
	| { screen: "missing" };

/** An address read: its screen, and the settings section open over it. */
export interface Place {
	route: Route;
	settings: string | undefined;
}

/** Reads a path and a query as a place. */
export function parsePlace(pathname: string, search: string): Place {
	const query = new URLSearchParams(search);
	const settings = query.get("settings") ?? undefined;
	const session = /^\/s\/([^/]+)\/?$/.exec(pathname);
	if (session !== null) {
		try {
			return { route: { screen: "session", session: decodeURIComponent(session[1]!) }, settings };
		} catch {
			// A "%" that begins no escape: no session has that address.
			return { route: { screen: "missing" }, settings };
		}
	}
	if (pathname !== "/") return { route: { screen: "missing" }, settings };
	return { route: { screen: "start", folder: query.get("folder") ?? undefined }, settings };
}

/** The settings modal's start, as `Place.settings` names it: its first section on a desktop, its list on a phone. */
export const SETTINGS_START = "";

/** The address of a place. */
export function hrefOf(route: Route, settings?: string): string {
	const path = route.screen === "session" ? `/s/${encodeURIComponent(route.session)}` : "/";
	const query = new URLSearchParams();
	if (route.screen === "start" && route.folder !== undefined) query.set("folder", route.folder);
	if (settings !== undefined) query.set("settings", settings);
	return query.size === 0 ? path : `${path}?${query}`;
}

/** The page's place and how to move. */
export interface Router {
	place(): Place;
	subscribe(changed: () => void): () => void;
	/** Go to an address of the app: a new history entry, or the current one replaced. */
	go(href: string, how?: "push" | "replace"): void;
	/** Leave what was opened over a screen (the settings modal): Back when the page opened it, else in place. */
	closeOverlay(): void;
}

/** A router over the browser's history. */
export function historyRouter(): Router {
	const listeners = new Set<() => void>();
	let place = parsePlace(location.pathname, location.search);
	const moved = () => {
		place = parsePlace(location.pathname, location.search);
		for (const changed of listeners) changed();
	};
	window.addEventListener("popstate", moved);
	return {
		place: () => place,
		subscribe: (changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		go: (href, how = "push") => {
			const url = new URL(href, location.href);
			const to = parsePlace(url.pathname, url.search);
			// Opening settings over a screen is a step Back closes; moving between its sections is no step, and neither
			// is going where the page already is.
			const opens = to.settings !== undefined && place.settings === undefined;
			const within = to.settings !== undefined && place.settings !== undefined;
			const here = hrefOf(to.route, to.settings) === hrefOf(place.route, place.settings);
			if (how === "replace" || within || here) history.replaceState(history.state, "", href);
			else history.pushState({ overlay: opens }, "", href);
			moved();
		},
		closeOverlay: () => {
			if (history.state?.overlay === true) history.back();
			else {
				history.replaceState(null, "", hrefOf(place.route));
				moved();
			}
		},
	};
}

/** A router that keeps its place in memory, for the fixture page. */
export function memoryRouter(href: string): Router {
	const listeners = new Set<() => void>();
	const read = (address: string) => {
		const url = new URL(address, "http://fixture");
		return parsePlace(url.pathname, url.search);
	};
	let place = read(href);
	const set = (next: Place) => {
		place = next;
		for (const changed of listeners) changed();
	};
	return {
		place: () => place,
		subscribe: (changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		go: (address) => set(read(address)),
		closeOverlay: () => set({ route: place.route, settings: undefined }),
	};
}

/** The router of the tree below. */
export const RouterContext = createContext<Router | undefined>(undefined);

/** The page's router. */
export function useRouter(): Router {
	const router = use(RouterContext);
	if (router === undefined) throw new Error("useRouter needs a RouterContext above it");
	return router;
}

/** The place the page is at, followed. */
export function usePlace(): Place {
	const router = useRouter();
	return useSyncExternalStore(router.subscribe, router.place);
}

/**
 * For the app's root `onClick`: a plain click on a link to a place in the app moves the page there without a load.
 * Links stay real `<a href>` with no handler of their own, so they can be copied, or opened in another tab.
 */
export function followLink(event: MouseEvent, router: Router): void {
	if (event.defaultPrevented || event.button !== 0) return;
	if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
	// A click's target is an element.
	const link = (event.target as Element).closest("a[href]");
	if (!(link instanceof HTMLAnchorElement) || link.target !== "" || link.hasAttribute("download")) return;
	if (link.origin !== location.origin) return;
	event.preventDefault();
	router.go(link.pathname + link.search);
}
