// What pi is configured with that the Settings screen only reads: key bindings, MCP servers, the changelog.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { getPackageDir } from "@earendil-works/pi-coding-agent";
import type { McpServerInfo } from "../protocol/methods.ts";
import { Keybindings, loadMcpConfig } from "./pi-internal.ts";

/** The keys bound to each of pi's actions: its defaults under the person's `keybindings.json`. */
export function readKeybindings(agentDir: string): Record<string, string[]> {
	const bindings = Keybindings.create(agentDir).getEffectiveConfig();
	return Object.fromEntries(Object.entries(bindings).map(([action, keys]) => [action, [keys ?? []].flat()]));
}

/** The MCP servers of `mcp.json`, the person's and a trusted project's. Whether one is connected, a session knows. */
export function readMcpServers(agentDir: string, cwd: string | undefined, projectTrusted: boolean): McpServerInfo[] {
	const { servers } = loadMcpConfig({ agentDir, cwd: cwd ?? homedir(), projectTrusted });
	return servers.map(({ name, config, scope }) => ({
		name,
		scope: scope === "global" || scope === undefined ? "user" : scope,
		transport: "url" in config ? "http" : "stdio",
		enabled: config.enabled !== false,
		state: config.enabled === false ? "disabled" : "unknown",
		error: undefined,
		exposure: config.exposure ?? "codemode",
		tools: [],
	}));
}

/** The changelog of the pi this GUI runs. */
export async function readChangelog(): Promise<string> {
	return readFile(join(getPackageDir(), "CHANGELOG.md"), "utf8");
}
