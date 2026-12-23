// How pi reaches the `pi-gui` server: inside this process, over a pair of in-memory transports, with no socket and
// no secret for anything else on the machine to find. pi's MCP extension takes one transport factory for all of its
// servers, so this one answers the in-process transport for `pi-gui` and pi's own for every other server.

import type { McpTransportFactory } from "@earendil-works/pi-coding-agent";
import type { JsonRpcMessage, McpTransport } from "@earendil-works/pi-mcp";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { createDefaultTransport } from "../../pi-internal.ts";
import { SERVER_NAME } from "./server.ts";

/** The command of the server's registration: pi wants one, and nothing ever runs it. */
export const IN_PROCESS = "(inside pi-gui)";

let create: (() => Server) | undefined;

/** Have connections to `pi-gui` reach the server `make` answers. A host has one session, so one server. */
export function serve(make: () => Server): void {
	create = make;
}

/** The client's end of a connection to `server`: the near end of the MCP SDK's in-memory pair, as pi's client takes one. */
function connect(server: Server): McpTransport {
	const [near, far] = InMemoryTransport.createLinkedPair();
	const listeners = {
		message: new Set<(message: JsonRpcMessage) => void>(),
		error: new Set<(error: Error) => void>(),
		close: new Set<() => void>(),
	};
	const on =
		<L>(all: Set<L>) =>
		(listener: L) => {
			all.add(listener);
			return () => void all.delete(listener);
		};
	near.onmessage = (message) => {
		for (const listener of listeners.message) listener(message as JsonRpcMessage);
	};
	near.onerror = (error) => {
		for (const listener of listeners.error) listener(error);
	};
	near.onclose = () => {
		for (const listener of listeners.close) listener();
	};
	// The far end keeps what is sent to it before it starts, so the client finds its peer whichever starts first.
	void server.connect(far);
	return {
		start: () => near.start(),
		send: (message) => near.send(message as JSONRPCMessage),
		close: () => near.close(),
		onMessage: on(listeners.message),
		onError: on(listeners.error),
		onClose: on(listeners.close),
	};
}

/** The transport factory for pi's MCP extension (see the file's head). */
export const guiTransport: McpTransportFactory = (entry, cwd, authProvider) =>
	entry.name === SERVER_NAME && entry.scope === "extension" && create
		? connect(create())
		: createDefaultTransport(entry, cwd, authProvider);
