// pi's `/debug` for a session without a terminal: the session's messages as the model gets them, one JSON object a
// line, written over pi's debug log in its agent directory. pi's own also holds its rendered terminal lines; a page
// has none.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type AgentSession, getAgentDir } from "@earendil-works/pi-coding-agent";

/** Write the debug log of `session` and answer its path. */
export function writeDebugLog(session: AgentSession): string {
	const path = join(getAgentDir(), "pi-debug.log");
	const lines = [
		`Debug output at ${new Date().toISOString()}`,
		"",
		"=== Agent messages (JSONL) ===",
		...session.messages.map((message) => JSON.stringify(message)),
		"",
	];
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, lines.join("\n"));
	return path;
}
