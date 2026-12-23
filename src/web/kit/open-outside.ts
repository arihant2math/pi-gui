// Opening a web address outside the page by itself, with no press of the person's behind it: the page a sign-in goes
// on at, an address the agent asks for. The Mac app's web view opens no window, so there the app hands the address to
// the person's browser; in a browser it is a new tab, which the browser may refuse. Only a web address ever opens:
// an address may come from a canvas or a model, and a `javascript:` one would run as this page.

import { hostOpen } from "../app/host-bridge.ts";

/** `url` as the browser reads it when it is a web address (http or https); nothing for any other kind. */
export function webAddress(url: string): string | undefined {
	if (!URL.canParse(url)) return undefined;
	const { protocol, href } = new URL(url);
	return protocol === "http:" || protocol === "https:" ? href : undefined;
}

/** Opens `url` outside the page; answers whether it did, so the caller can offer a link to press where it didn't. */
export function openOutside(url: string): boolean {
	const address = webAddress(url);
	if (address === undefined) return false;
	if (hostOpen(address)) return true;
	// `noopener` gives the tab no way back to this page, and so hides whether it opened: a browser opens a tab only
	// while a press of the person's is fresh.
	if (!navigator.userActivation.isActive) return false;
	window.open(address, "_blank", "noopener,noreferrer");
	return true;
}
