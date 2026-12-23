// The words of a tool without a card of its own (an extension's, an MCP server's): "Used web_fetch", described by why
// it failed, else by its first short text argument. After Pi Roam's generic words (plugins/transcript/cards.ts).

import type { Call } from "../model/rows.ts";
import { errorText, firstLine } from "./call-text.ts";
import type { ToolCard } from "./card.ts";
import { messages } from "./messages.ts";

/** An MCP tool's name: its server, then its own. */
const MCP = /^mcp__(.+?)__(.+)$/;

/** A tool's name as words show it: an MCP tool by its server ("radius: web_search"), any other as it is. */
export function toolTitle(name: string): string {
	const parts = MCP.exec(name);
	return parts === null ? name : messages.serverTool(parts[1]!, parts[2]!);
}

/** A short text argument names a call: at most this long. */
const SHORT = 120;

/** A call's first short text argument. */
function shortArgument(call: Call): string | undefined {
	return Object.values(call.args).find(
		(value): value is string => typeof value === "string" && value.trim() !== "" && value.length <= SHORT,
	);
}

/** The words of any tool without a card. No summary: a run says "Used web_fetch 3 times". */
export const fallbackWords: ToolCard = {
	describe: (call) => ({ kind: "tool", verb: messages.used, object: toolTitle(call.name) }),
	running: (call) => ({ kind: "tool", verb: messages.running, object: toolTitle(call.name) }),
	description: (call) => firstLine(errorText(call) ?? "") ?? shortArgument(call),
};
