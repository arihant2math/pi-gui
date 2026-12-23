// How pi reaches the `pi-gui` server: inside this process, over a pair of in-memory transports, with no socket and
// no secret for anything else on the machine to find. pi's MCP extension takes one transport factory for all of its
// servers, so this one answers the in-process transport for `pi-gui` and pi's own for every other server.

import type { McpTransportFactory } from "@earendil-works/pi-coding-agent";
import type { JsonRpcMessage, McpTransport } from "@earendil-works/pi-mcp";
import { createInMemoryTransportPair } from "@earendil-works/pi-mcp/testing";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { SERVER_NAME } from "./server.ts";

// pi lets a host replace the factory but does not export the one it replaces. pi is pinned, so it stays where it is
// (as with `server/pi-internal.ts`).
const { createDefaultTransport } = (await import(
	new URL("./extensions/mcp/runtime.js", import.meta.resolve("@earendil-works/pi-coding-agent")).href
)) as { createDefaultTransport: McpTransportFactory };

/** The command of the server's registration: pi wants one, and nothing ever runs it. */
export const IN_PROCESS = "(inside pi-gui)";

let create: (() => Server) | undefined;

/** Have connections to `pi-gui` reach the server `make` answers. A host has one session, so one server. */
export function serve(make: () => Server): void {
	create = make;
}

/** The client's end of a connection to `server`. */
function connect(server: Server): McpTransport {
	const { client, server: far } = createInMemoryTransportPair();
	const side: Transport = {
		start: () => far.start(),
		send: (message) => far.send(message as JsonRpcMessage),
		close: () => far.close(),
	};
	far.onMessage((message) => side.onmessage?.(message as JSONRPCMessage));
	far.onClose(() => side.onclose?.());
	// `connect` takes the far end's messages and starts it before it first waits, so the client finds its peer there.
	void server.connect(side);
	return client;
}

/** The transport factory for pi's MCP extension (see the file's head). */
export const guiTransport: McpTransportFactory = (entry, cwd, authProvider) =>
	entry.name === SERVER_NAME && entry.scope === "extension" && create
		? connect(create())
		: createDefaultTransport(entry, cwd, authProvider);
