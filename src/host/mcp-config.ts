// The MCP servers pi is configured with, as the page lists them: read from `mcp.json` the way pi's MCP extension reads
// it, and changed there the way its `/mcp` manager changes it. The server answers with this for a folder without a
// session; a session's host adds what its connections know (mcp.ts).
//
// pi does not export its reader and writer of `mcp.json`. pi is pinned, so they are loaded from its files.

import { join } from "node:path";
import type { LoadedMcpConfig, McpServerEntry } from "@earendil-works/pi-coding-agent";
import type { McpExposure, McpServerInfo, McpServers } from "../protocol/session.ts";

const { loadMcpConfig, updateMcpServerConfig, getMcpToolExposure } = (await import(
	new URL("./extensions/mcp/config.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
)) as {
	loadMcpConfig(options: { agentDir: string; cwd: string; projectTrusted: boolean }): LoadedMcpConfig;
	updateMcpServerConfig(
		path: string,
		name: string,
		patch: { enabled?: boolean; exposure?: McpExposure },
		options: { override: boolean },
	): void;
	getMcpToolExposure(config: McpServerEntry["config"], tool: string): McpExposure;
};

export { getMcpToolExposure, loadMcpConfig };

/** A configured server as the page lists it, before anything is known of its connection. */
export function describeServer({ name, config, source, scope, override }: McpServerEntry): McpServerInfo {
	const http = "url" in config;
	return {
		name,
		scope: scope === "extension" || scope === "project" ? scope : "user",
		file: scope === "extension" ? undefined : source,
		override,
		transport: http ? "http" : "stdio",
		target: http ? config.url : [config.command, ...(config.args ?? [])].join(" "),
		enabled: config.enabled !== false,
		state: config.enabled === false ? "disabled" : "unknown",
		error: undefined,
		exposure: config.exposure ?? "codemode",
		tools: [],
		// As pi decides it: a server reached over HTTP with no `Authorization` header and no provider's token of its own.
		oauth: http && config.auth === undefined && !hasAuthorization(config.headers),
		signIn: undefined,
	};
}

function hasAuthorization(headers: Record<string, string> | undefined): boolean {
	return Object.keys(headers ?? {}).some((name) => name.toLowerCase() === "authorization");
}

/** The servers of `mcp.json` for a folder, the person's and a trusted project's, with the files they are written in. */
export function readMcpConfig(agentDir: string, cwd: string, projectTrusted: boolean): McpServers {
	const { servers, errors, projectConfig } = loadMcpConfig({ agentDir, cwd, projectTrusted });
	return {
		servers: servers.map(describeServer),
		userFile: join(agentDir, "mcp.json"),
		projectFile: projectConfig,
		errors,
	};
}

/**
 * Switch a server on or off, or change its exposure, in the file pi's `/mcp` would write: the one that defines it, the
 * project's that already overrides it, or with `inProject` the project's as a new override.
 */
export function writeMcpServer(
	agentDir: string,
	cwd: string,
	projectTrusted: boolean,
	name: string,
	patch: { enabled?: boolean; exposure?: McpExposure },
	inProject: boolean,
): void {
	const { servers, projectConfig } = loadMcpConfig({ agentDir, cwd, projectTrusted });
	const entry = servers.find((server) => server.name === name);
	if (!entry) throw new Error(`No MCP server is named "${name}".`);
	if (inProject && projectConfig === undefined) throw new Error("This folder has no trusted project.");
	const override = inProject ? projectConfig : entry.override;
	updateMcpServerConfig(override ?? entry.source, name, patch, { override: override !== undefined });
}
