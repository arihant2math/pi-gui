// Which form the rail takes on this device: the projects with their sessions, or the thread list. And the one project
// the thread list shows, while the person narrowed it.

import { stored } from "../kit/stored.ts";

/** Whether the rail is the thread list. */
export const threadList = stored("pi-gui.thread-list", false, (raw) => (typeof raw === "boolean" ? raw : undefined));

/** The folder of the one project the thread list shows; `null` for all. */
export const threadScope = stored<string | null>("pi-gui.thread-scope", null, (raw) =>
	typeof raw === "string" ? raw : undefined,
);
