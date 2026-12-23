// Opening a web address in a new tab for the agent or for a canvas's link. No press of the person's stands behind
// it, so the browser may refuse; then a notice offers the link for them to press. An address that isn't the web's
// is dropped: it comes from a model.

import { openOutside, webAddress } from "../kit/open-outside.ts";
import { notify } from "../notices/notices.ts";
import { messages } from "./messages.ts";

/** Open `url` in a new tab that knows nothing of this page. */
export function openTab(url: string): void {
	const address = webAddress(url);
	if (address === undefined || openOutside(address)) return;
	notify("info", messages.wantsToOpen(address), { actions: [{ label: messages.open, href: address }] });
}
