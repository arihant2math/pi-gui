// Opening a web address outside the page by itself, with no press of the person's behind it: the page a sign-in goes
// on at, an address the agent asks for. The Mac app's web view opens no window, so there the app hands the address to
// the person's browser; in a browser it is a new tab, which the browser may refuse.

import { hostOpen } from "../app/host-bridge.ts";

/** Opens `url` outside the page; answers whether it did, so the caller can offer a link to press where it didn't. */
export function openOutside(url: string): boolean {
	if (hostOpen(url)) return true;
	// Opened empty and cut off from this page before the address loads: `noopener` would hide whether it opened.
	const tab = window.open("", "_blank");
	if (tab === null) return false;
	tab.opener = null;
	tab.location.replace(url);
	return true;
}
