// The gui feature: the MCP server `pi-gui`, which lets the agent use the window (canvases beside the conversation,
// questions to the person, notifications, opening things, what the window shows, the session's name and its
// terminals). It is a real MCP server inside this process, registered with pi for every session, so scripts reach it
// as the codemode namespace `mcp__pi_gui`.

import type { Feature, HostContext } from "../../feature.ts";
import { askTool } from "./ask-tool.ts";
import { canvasTools } from "./canvas-tools.ts";
import { Canvases } from "./canvases.ts";
import { notifyTool } from "./notify-tool.ts";
import { openTool } from "./open-tool.ts";
import { createServer, DESCRIPTION, SERVER_NAME } from "./server.ts";
import { sessionTools } from "./session-tools.ts";
import { stateTool, Windows } from "./state-tool.ts";
import { terminalTools } from "./terminal-tools.ts";
import { IN_PROCESS, serve } from "./transport.ts";

/** What a canvas may send at once, as JSON. */
const MAX_EVENT = 64 * 1024;

interface Kept {
	canvases: Canvases;
	windows: Windows;
}

const kept = new WeakMap<HostContext, Kept>();

/** The canvases and the windows of a host's session: the same for its extension and its methods. */
function keptOf(host: HostContext): Kept {
	let own = kept.get(host);
	if (!own) {
		own = { canvases: new Canvases(host), windows: new Windows(host) };
		kept.set(host, own);
	}
	return own;
}

/** The gui feature (see the file's head). */
export const gui: Feature = {
	name: "gui",
	title: "App tools",
	extension: (host) => (pi) => {
		const { canvases, windows } = keptOf(host);
		serve(() =>
			createServer([
				...canvasTools(host, canvases),
				askTool(host),
				notifyTool(host),
				openTool(host, canvases),
				stateTool(windows),
				...sessionTools(host),
				...terminalTools(host),
			]),
		);
		// The timeout is pi's default, said here because the tools that wait rely on it: they send progress well within it.
		pi.registerMcpServer(SERVER_NAME, { command: IN_PROCESS, description: DESCRIPTION, timeout: 60 });
		pi.on("session_start", (_event, ctx) => canvases.restore(ctx.sessionManager.getEntries()));
	},
	methods: (host) => {
		const { canvases, windows } = keptOf(host);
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
			"session.guiState": ({ id, window }) => {
				windows.answer(id, window);
				return null;
			},
		};
	},
};
