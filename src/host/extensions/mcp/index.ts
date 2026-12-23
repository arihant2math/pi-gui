// The session's MCP servers for the page: what pi's MCP extension has connected, and its acts on one of them.
//
// pi's extension keeps its servers to itself and shows them only in a terminal. Three things reach them from outside.
// The extension is made with this file's options, so it says what it read of `mcp.json` and which address a sign-in
// opens. Every server's connection is an `McpServerConnection`, whose `changed()` runs on each change of its state:
// wrapped here, it collects the connections of this process, which are one session's. And the extension's command
// `/mcp reconnect|login|logout <server>` works without a terminal; it is run with a `ctx.ui` of this file's, so what
// it says comes back as the act's outcome and nothing of it reaches the conversation.

import { AsyncLocalStorage } from "node:async_hooks";
import { join } from "node:path";
import {
	type ExtensionAPI,
	type ExtensionUIContext,
	getAgentDir,
	type LoadedMcpConfig,
	type McpExtensionOptions,
	type McpServerEntry,
} from "@earendil-works/pi-coding-agent";
import type { McpServerInfo, McpServers } from "../../../protocol/session.ts";
import { equal } from "../../equal.ts";
import type { Feature, HostContext } from "../../feature.ts";
import { describeServer } from "../../mcp-config.ts";
import {
	getMcpToolExposure,
	loadMcpConfig,
	type McpConnection,
	McpServerConnection,
	openBrowser,
} from "../../pi-internal.ts";

/** The open connection of each server, by its name. */
const connections = new Map<string, McpConnection>();
let onChange: () => void = () => {};

/** The configuration the session started with: what its connections were made from. */
let loaded: LoadedMcpConfig = { servers: [], errors: [] };

/** A sign-in going on: the address to open, and how to give it up. */
interface SignIn {
	url: string | undefined;
	cancel(): void;
}

/** The sign-in on whose behalf pi runs right now. */
const signingIn = new AsyncLocalStorage<SignIn>();

const read = (cwd: string, projectTrusted: boolean) => loadMcpConfig({ agentDir: getAgentDir(), cwd, projectTrusted });

/** What pi's MCP extension is made with for this file: it reads `mcp.json` and opens a sign-in's address through here. */
export const mcpOptions: Pick<McpExtensionOptions, "loadConfig" | "openUrl"> = {
	loadConfig: (ctx) => {
		loaded = read(ctx.cwd, ctx.isProjectTrusted());
		return loaded;
	},
	openUrl: (url) => {
		const signIn = signingIn.getStore();
		if (signIn) signIn.url = url;
		onChange();
		openBrowser(url);
	},
};

const changed = McpServerConnection.prototype.changed;
McpServerConnection.prototype.changed = function (this: McpConnection) {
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
	/** The sign-ins going on, by server. */
	const signIns = new Map<string, SignIn>();
	let timer: NodeJS.Timeout | undefined;

	const servers = (): McpServers => {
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
			host.patchState({ mcp: servers() });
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
		const flow: SignIn = { url: undefined, cancel: () => {} };
		signIns.set(server, flow);
		publish(host);
		// pi waits in `input` for the address the browser ended on, pasted by hand. The browser is on this machine and
		// reaches pi by itself, so nothing is asked: the wait ends when it did, or when the person gives up.
		const input: ExtensionUIContext["input"] = (_title, _placeholder, options) =>
			new Promise((resolve) => {
				flow.cancel = () => resolve(undefined);
				options?.signal?.addEventListener("abort", () => resolve(undefined), { once: true });
			});
		try {
			await signingIn.run(flow, () => command(host, `login ${server}`, { input }));
		} finally {
			signIns.delete(server);
			publish(host);
		}
	};

	return {
		name: "mcp",
		extension: (host) => (pi) => {
			api = pi;
			onChange = () => publish(host);
			pi.on("session_start", () => publish(host));
			pi.on("mcp_servers_change", () => publish(host));
			// pi refuses a `pi` whose session ended; connections still change as they close, until the next one starts.
			pi.on("session_shutdown", () => {
				api = undefined;
			});
		},
		// `mcp.json` changed in Settings or another session. pi reads it as a session starts, so one whose servers are
		// no longer what the file says starts over; a change that is not this folder's leaves it alone.
		changed: (host, what) => {
			if (what !== "mcp") return;
			const now = read(host.runtime.cwd, host.session.settingsManager.isProjectTrusted());
			if (!equal(now, loaded)) host.reloadWhenIdle();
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
