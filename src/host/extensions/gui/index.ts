// The gui feature: the MCP server `pi-gui`, which lets the agent use the window (canvases beside the conversation,
// questions to the person, notifications, opening things, the session's name). It is a real MCP server inside this
// process, registered with pi for every session, so scripts reach it as the codemode namespace `mcp__pi_gui`.

import type { Feature, HostContext } from "../../feature.ts";
import { askTool } from "./ask-tool.ts";
import { canvasTools } from "./canvas-tools.ts";
import { Canvases } from "./canvases.ts";
import { notifyTool } from "./notify-tool.ts";
import { openTool } from "./open-tool.ts";
import { createServer, DESCRIPTION, SERVER_NAME } from "./server.ts";
import { sessionTools } from "./session-tools.ts";
import { IN_PROCESS, serve } from "./transport.ts";

/** What a canvas may send at once, as JSON. */
const MAX_EVENT = 64 * 1024;

const kept = new WeakMap<HostContext, Canvases>();

/** The canvases of a host's session: the same for its extension and its methods. */
function canvasesOf(host: HostContext): Canvases {
	let canvases = kept.get(host);
	if (!canvases) {
		canvases = new Canvases(host);
		kept.set(host, canvases);
	}
	return canvases;
}

/** The gui feature (see the file's head). */
export const gui: Feature = {
	name: "gui",
	title: "App tools",
	extension: (host) => (pi) => {
		const canvases = canvasesOf(host);
		serve(() =>
			createServer([
				...canvasTools(host, canvases),
				askTool(host),
				notifyTool(host),
				openTool(host, canvases),
				...sessionTools(host),
			]),
		);
		// The timeout is pi's default, said here because the tools that wait rely on it: they send progress well within it.
		pi.registerMcpServer(SERVER_NAME, { command: IN_PROCESS, description: DESCRIPTION, timeout: 60 });
		pi.on("session_start", (_event, ctx) => canvases.restore(ctx.sessionManager.getEntries()));
	},
	methods: (host) => {
		const canvases = canvasesOf(host);
		return {
			"session.closeCanvas": ({ id }) => {
				canvases.remove(id);
				return null;
			},
			"session.canvasEvent": ({ id, value }) => {
				if ((JSON.stringify(value) ?? "").length > MAX_EVENT)
					throw new Error("A canvas sends at most 64 KB at once.");
				canvases.send(id, value);
				return null;
			},
			"session.canvasImage": ({ id }) => canvases.image(id),
		};
	},
};
