// The session's MCP servers for the page: what pi's MCP extension has connected, and its acts on one of them.
//
// pi's extension keeps its servers to itself and shows them only in a terminal. Two things of the pinned pi reach
// them from outside. Every server's connection is an `McpServerConnection`, whose `changed()` runs on each change of
// its state: wrapped here, it collects the connections of this process, which are one session's. And the extension's
// command `/mcp reconnect|login|logout <server>` works without a terminal; it is run with a `ctx.ui` of this file's,
// so what it says comes back as the act's outcome and nothing of it reaches the conversation.

import { join } from "node:path";
import {
	type ExtensionAPI,
	type ExtensionUIContext,
	getAgentDir,
	type LoadedMcpConfig,
	type McpServerEntry,
} from "@earendil-works/pi-coding-agent";
import type { McpServerInfo, McpServers } from "../../../protocol/session.ts";
import type { Feature, HostContext } from "../../feature.ts";
import { describeServer, getMcpToolExposure, loadMcpConfig } from "../../mcp-config.ts";

/** What this file reads of one of pi's connections. */
interface Connection {
	entry: McpServerEntry;
	state: "connecting" | "connected" | "disconnected" | "needs-auth" | "failed" | "closed";
	error: string | undefined;
	tools: { name: string; description?: string }[];
	oauthUrl: string | undefined;
	changed(): void;
}

const { McpServerConnection } = (await import(
	new URL("./extensions/mcp/runtime.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
)) as { McpServerConnection: { prototype: Connection } };

/** The open connection of each server, by its name. */
const connections = new Map<string, Connection>();
let onChange: () => void = () => {};

const changed = McpServerConnection.prototype.changed;
McpServerConnection.prototype.changed = function (this: Connection) {
	if (this.state !== "closed") connections.set(this.entry.name, this);
	else if (connections.get(this.entry.name) === this) connections.delete(this.entry.name);
	onChange();
	changed.call(this);
};

/** How long changes gather before the page is told: servers connect in a burst as a session starts. */
const SOON = 50;

/** A name as pi compares server names: by the tool namespace it gives. */
const namespace = (name: string) => name.replace(/[^A-Za-z0-9_]/g, "_");

/** A server as it stands now: its entry, and what its connection knows. */
function live(entry: McpServerEntry, signIn: McpServerInfo["signIn"]): McpServerInfo {
	const info = describeServer(entry);
	const connection = connections.get(entry.name);
	if (!info.enabled) return info;
	// Enabled and without a connection: pi is about to open one.
	if (!connection) return { ...info, state: "connecting" };
	const connected = connection.state === "connected";
	return {
		...info,
		state: connection.state === "closed" ? "connecting" : connection.state,
		error: connected ? undefined : connection.error,
		tools: connected
			? connection.tools.map(({ name, description = "" }) => ({
					name,
					description: description.split("\n", 1)[0] as string,
					exposure: getMcpToolExposure(entry.config, name),
				}))
			: [],
		oauth: connection.oauthUrl !== undefined,
		signIn,
	};
}

function create(): Feature {
	let api: ExtensionAPI | undefined;
	/** The configuration the session started with: what its connections were made from. */
	let loaded: LoadedMcpConfig = { servers: [], errors: [] };
	/** The sign-ins going on, by server: the address to open, and how to give one up. */
	const signIns = new Map<string, { url: string | undefined; cancel(): void }>();
	let timer: NodeJS.Timeout | undefined;

	const read = (): McpServers => {
		const taken = new Set(loaded.servers.map(({ name }) => namespace(name)));
		// Servers an extension registers, the built-in `pi-gui` among them; `mcp.json` wins a name, as in pi.
		const registered = (api?.getMcpServers() ?? [])
			.filter(({ name }) => !taken.has(namespace(name)))
			.map(
				({ name, config, extensionPath }): McpServerEntry => ({
					name,
					config,
					source: extensionPath,
					scope: "extension",
				}),
			);
		return {
			servers: [...loaded.servers, ...registered].map((entry) => {
				const signIn = signIns.get(entry.name);
				return live(entry, signIn && { url: signIn.url });
			}),
			userFile: join(getAgentDir(), "mcp.json"),
			projectFile: loaded.projectConfig,
			errors: loaded.errors,
		};
	};

	const publish = (host: HostContext) => {
		if (timer !== undefined) return;
		timer = setTimeout(() => {
			timer = undefined;
			host.patchState({ mcp: read() });
		}, SOON);
	};

	/** Run pi's `/mcp <args>` with `ui` in place of the conversation's, and fail with what it reports as an error. */
	const command = async (host: HostContext, args: string, ui: Partial<ExtensionUIContext> = {}): Promise<void> => {
		const runner = host.session.extensionRunner;
		const mcp = runner.getCommand("mcp");
		if (!mcp) throw new Error("This session runs without MCP.");
		let failure: string | undefined;
		const context = runner.createCommandContext();
		const notify: ExtensionUIContext["notify"] = (message, level) => {
			if (level === "error") failure = message;
		};
		Object.defineProperty(context, "ui", { value: { ...context.ui, notify, ...ui } });
		await mcp.handler(args, context);
		if (failure !== undefined) throw new Error(failure);
	};

	/** Sign in to a server in the browser; over when the browser came back, the person gave up, or it failed. */
	const signIn = async (host: HostContext, server: string): Promise<void> => {
		if (signIns.has(server)) throw new Error("A sign-in to this server is already going on.");
		const flow = { url: undefined as string | undefined, cancel: () => {} };
		signIns.set(server, flow);
		publish(host);
		let failure: string | undefined;
		try {
			await command(host, `login ${server}`, {
				// pi says the address to open in a line of its own, then opens it; "Sign-in cancelled." is no failure.
				notify: (message, level) => {
					const address = message.split("\n").at(-1) ?? "";
					if (level === "error") failure = message;
					else if (URL.canParse(address)) flow.url = address;
					publish(host);
				},
				// pi waits here for the address the browser ended on, pasted by hand. The browser is on this machine and
				// reaches pi by itself, so nothing is asked: the wait ends when it did, or when the person gives up.
				input: (_title, _placeholder, options) =>
					new Promise((resolve) => {
						flow.cancel = () => resolve(undefined);
						options?.signal?.addEventListener("abort", () => resolve(undefined), { once: true });
					}),
			});
		} finally {
			signIns.delete(server);
			publish(host);
		}
		if (failure !== undefined) throw new Error(failure);
	};

	return {
		name: "mcp",
		extension: (host) => (pi) => {
			api = pi;
			onChange = () => publish(host);
			pi.on("session_start", (_event, ctx) => {
				// As pi's MCP extension reads it at the same moment.
				loaded = loadMcpConfig({ agentDir: getAgentDir(), cwd: ctx.cwd, projectTrusted: ctx.isProjectTrusted() });
				publish(host);
			});
			pi.on("mcp_servers_change", () => publish(host));
			// pi refuses a `pi` whose session ended; connections still change as they close, until the next one starts.
			pi.on("session_shutdown", () => {
				api = undefined;
			});
		},
		methods: (host) => ({
			"session.mcpAct": async ({ server, act }) => {
				switch (act) {
					case "reconnect":
						await command(host, `reconnect ${server}`);
						break;
					case "signIn":
						await signIn(host, server);
						break;
					case "cancelSignIn":
						signIns.get(server)?.cancel();
						break;
					case "signOut":
						await command(host, `logout ${server}`);
						break;
				}
				return null;
			},
		}),
	};
}

/** The MCP servers of the session, for the page. */
export const mcp: Feature = create();
