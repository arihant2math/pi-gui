// The `pi-gui` MCP server: a set of tools listed and called over MCP. A result is the tool's own object, as text and
// as `structuredContent`; a failure is an error result with the tool's words.

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js";
import type { Tool } from "./tool.ts";

/** The server's name: its tools are `mcp__pi_gui__<tool>` and scripts reach them as the namespace `mcp__pi_gui`. */
export const SERVER_NAME = "pi-gui";

/** The namespace's line in the system prompt. */
export const DESCRIPTION =
	"The pi-gui window the person is using: show a canvas beside the conversation, ask them questions, notify them, open a file, a link or a pane, see which panes are open and what is selected in a canvas, read or set the session's name, read and type into the session's terminals or open one";

const INSTRUCTIONS = `Tools of the pi-gui window. Each call resolves to { content, structuredContent, isError }: read structuredContent.
A canvas is a pane beside the conversation that stays until you close it and comes back when the session is reopened: canvas_show makes or replaces one, canvas_update changes it, canvas_wait reads what an html canvas sent with pi.send(value).
ask waits for the person's answers; notify reaches them when they look elsewhere; open shows a file, a link or a pane; gui_state says which panes are open, in sight and focused, and what the person selected in a canvas.
The session's terminals are shells the person and you share: terminal_list names them, terminal_open starts one, terminal_read answers what one shows, terminal_write types into it.`;

/** pi gives up on a call after 60 seconds without a word; a tool that waits says its words this often. */
const BEAT_MS = 15_000;

/** An MCP server over `tools`. */
export function createServer(tools: Tool[]): Server {
	const server = new Server(
		{ name: SERVER_NAME, version: "1" },
		{ capabilities: { tools: {} }, instructions: INSTRUCTIONS },
	);
	server.setRequestHandler(ListToolsRequestSchema, () => ({
		tools: tools.map(({ name, description, input, output, readOnly }) => ({
			name,
			description,
			inputSchema: input as { type: "object" },
			outputSchema: output as { type: "object" },
			annotations: { readOnlyHint: readOnly === true },
		})),
	}));
	server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal, sendNotification }) => {
		const tool = tools.find((each) => each.name === params.name);
		if (!tool) throw new McpError(ErrorCode.InvalidParams, `There is no tool ${params.name}.`);
		const progressToken = params._meta?.progressToken;
		let beats = 0;
		const beat =
			tool.waiting === undefined || progressToken === undefined
				? undefined
				: setInterval(() => {
						const progress = { progressToken, progress: ++beats, message: tool.waiting };
						// A caller that has gone hears nothing, and needs to hear nothing.
						sendNotification({ method: "notifications/progress", params: progress }).catch(() => {});
					}, BEAT_MS);
		try {
			const result = await tool.run(params.arguments ?? {}, signal);
			return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
		} catch (error) {
			const text = error instanceof Error ? error.message : String(error);
			return { content: [{ type: "text", text }], isError: true };
		} finally {
			clearInterval(beat);
		}
	});
	return server;
}
