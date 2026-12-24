// The notices' words.

import { reason } from "./notices.ts";

/** Every string of this area, by key. */
export const messages = {
	close: "Close",
	/** A command that failed: its title, then why. */
	failed: (title: string, why: string) => `${title} didn't work: ${reason(why)}`,
};
