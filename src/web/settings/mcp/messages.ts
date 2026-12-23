// The words of the MCP servers section.

import type { McpExposure, McpServerInfo } from "../../../protocol/session.ts";

const EXPOSURES: Record<McpExposure, string> = {
	codemode: "From scripts",
	direct: "Directly",
	deferred: "Through tool search",
	hidden: "Not at all",
};

/** A state said under a server's name. A connected server and one whose state isn't known say nothing. */
const STATES: Record<McpServerInfo["state"], string | undefined> = {
	connected: undefined,
	unknown: undefined,
	connecting: "Connecting…",
	disconnected: "Disconnected",
	failed: "Couldn't connect",
	"needs-auth": "Needs a sign-in",
	disabled: "Off",
};

/** Every string of this section, by key. */
export const messages = {
	title: "MCP servers",
	slash: "See the MCP servers, or sign in to one",
	loading: "Loading…",
	couldntLoad: "Couldn't load the MCP servers.",
	none: "No MCP servers yet. Add one to mcp.json.",
	state: (state: McpServerInfo["state"]) => STATES[state],
	reconnectsLater: "It connects again the next time one of its tools is called.",
	thisApp: "This app",
	use: "Use this server",
	savedIn: (file: string) => `Saved in ${file}`,
	offHere: "Switch off for this project only",
	onHere: "Switch on for this project only",
	exposure: "Tools are called",
	exposureOf: (exposure: McpExposure) => EXPOSURES[exposure],
	reconnect: "Reconnect",
	signIn: "Sign in…",
	signedIn: "Signed in",
	signOut: "Sign out…",
	signOutOf: (name: string) => `Sign out of ${name}?`,
	signOutText: "The sign-in stored on this computer is removed.",
	signOutAct: "Sign out",
	signingIn: "Sign in on the page that opened in your browser.",
	openAgain: "Open the page again",
	cancel: "Cancel",
	tools: "Tools",
	noTools: "It offers no tools.",
	files: "Files",
	yourFile: "Your mcp.json",
	projectFile: "This project's mcp.json",
	copyPath: "Copy path",
	stale: "This session picks the change up when it's reloaded.",
	reload: "Reload",
};
