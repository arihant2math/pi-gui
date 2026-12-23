// The extensions a pi-gui session loads, named for the page. The set is fixed; no other extension loads.

import { existsSync } from "node:fs";
import { join } from "node:path";

const builtIn: { name: string; source: string }[] = [
	{ name: "mcp", source: "pi" },
	{ name: "tool_search", source: "pi" },
	{ name: "codemode", source: "pi-gui" },
	{ name: "subagents", source: "pi-gui" },
	{ name: "service-tier", source: "pi-gui" },
	{ name: "token-speed", source: "pi-gui" },
	{ name: "btw", source: "pi-gui" },
	{ name: "gui", source: "pi-gui" },
];

/** The fixed extensions, and the two of the person's pi install that load from it when they are there. */
export function lockedExtensions(agentDir: string): { name: string; source: string }[] {
	const installed = ["pi-web-access", "pi-ghostty"]
		.map((name) => ({ name, source: join(agentDir, "npm", "node_modules", name) }))
		.filter(({ source }) => existsSync(source));
	return [...builtIn, ...installed];
}
