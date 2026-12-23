// The marks of settled sessions that an earlier version kept in a file of its own, `<agent dir>/pi-gui/settled.json`:
// taken into the sessions' own files once, as the server starts, and the file and its folder removed.

import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { appendSettled, isSettledMark } from "../host/settled.ts";
import type { SessionIndex } from "./session-index.ts";

/** Move every mark of the old file to its session, where the session is still there. */
export async function migrateSettled(agentDir: string, index: SessionIndex): Promise<void> {
	const file = join(agentDir, "pi-gui", "settled.json");
	let marks: unknown;
	try {
		marks = JSON.parse(readFileSync(file, "utf8"));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
		// Not JSON any more: nothing in it can be kept.
	}
	await index.complete;
	for (const [id, mark] of Object.entries(marks ?? {})) {
		const session = index.get(id);
		if (!session || !isSettledMark(mark)) continue;
		// The old file said that a later message had brought a session back only when somebody next listed it.
		const settled = "settledAt" in mark && mark.settledAt >= session.modifiedAt;
		const at = "activeAt" in mark ? mark.activeAt : settled ? mark.settledAt : session.modifiedAt;
		appendSettled(SessionManager.open(session.file), settled, at);
	}
	rmSync(dirname(file), { recursive: true, force: true });
}
