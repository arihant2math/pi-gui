// Opening a web address in a new tab for the agent or for a canvas's link. No press of the person's stands behind
// it, so the browser may refuse; then a notice offers the link for them to press.

import { notify } from "../notices/notices.ts";
import { messages } from "./messages.ts";

/** Open `url` in a new tab that knows nothing of this page. */
export function openTab(url: string): void {
	// Opened empty and cut off from this page before the address loads: `noopener` would hide whether it opened.
	const tab = window.open("", "_blank");
	if (tab === null) {
		notify("info", messages.wantsToOpen(url), { actions: [{ label: messages.open, href: url }] });
		return;
	}
	tab.opener = null;
	tab.location.replace(url);
}
