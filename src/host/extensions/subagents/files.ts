// What a subagent leaves on disk, as pip's subagents extension laid it out: under `<agent dir>/subagents/`, one folder
// per parent session, holding `<id>.meta.json` (how the agent is started) beside the agent's own session file
// (`<time>_<id>.jsonl`, the agent's id being its session's id). The folder's listing is the index.

import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { Subagent } from "../../../protocol/session.ts";

/** Everything needed to start an agent again; kept as `<id>.meta.json`. */
export interface AgentLaunch {
	agentType: string;
	description: string;
	cwd: string;
	model?: string;
	thinking?: string;
	tools?: string[];
	excludeTools?: string[];
	systemPrompt: string;
	worktree?: { path: string; repo: string; head: string };
}

/** What a run that was cut short says of itself. */
export const STOPPED = "Stopped before it finished.";

const META = ".meta.json";
/** How much of a session file's end is read for its last message. */
const TAIL = 256 * 1024;

/** The folder of the subagents `parent` started: a session's id, or a subagent's. */
export function subagentsDir(parent: string): string {
	return join(getAgentDir(), "subagents", parent);
}

/** Keep how the agent `id` is started. */
export function writeLaunch(dir: string, id: string, launch: AgentLaunch): void {
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, `${id}${META}`), JSON.stringify(launch, null, 2));
}

/** How the agent `id` was started, if `dir` has such an agent. */
export function readLaunch(dir: string, id: string): AgentLaunch | undefined {
	try {
		const launch: unknown = JSON.parse(readFileSync(join(dir, `${id}${META}`), "utf8"));
		const { agentType, description, cwd } = launch as Partial<AgentLaunch>;
		const whole = typeof agentType === "string" && typeof description === "string" && typeof cwd === "string";
		return whole ? (launch as AgentLaunch) : undefined;
	} catch {
		return undefined;
	}
}

function names(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}

/** The session file of the agent `id`, once it has written one. */
export function sessionFile(dir: string, id: string): string | undefined {
	const name = names(dir).find((name) => name.endsWith(`_${id}.jsonl`));
	return name && join(dir, name);
}

/** How a session file's last message left its agent: nothing when it ended well, or as far as can be told. */
function failure(file: string, size: number): string | undefined {
	const length = Math.min(size, TAIL);
	const buffer = Buffer.alloc(length);
	const fd = openSync(file, "r");
	try {
		readSync(fd, buffer, 0, length, size - length);
	} finally {
		closeSync(fd);
	}
	for (const line of buffer.toString("utf8").split("\n").reverse()) {
		// A line that began before what was read does not start like this either.
		if (!line.startsWith('{"type":"message"')) continue;
		let message: { role?: unknown; stopReason?: unknown; errorMessage?: unknown };
		try {
			message = JSON.parse(line).message;
		} catch {
			return undefined;
		}
		if (message.role !== "assistant" || message.stopReason === "toolUse") return STOPPED;
		if (message.stopReason !== "error" && message.stopReason !== "aborted") return undefined;
		return typeof message.errorMessage === "string" && message.errorMessage ? message.errorMessage : STOPPED;
	}
	return undefined;
}

/** When pi made a session file, which its name begins with. */
function createdAt(name: string): number {
	const [, day, hours, minutes, seconds, millis] = /^(.+T)(\d+)-(\d+)-(\d+)-(\d+)Z_/.exec(name) ?? [];
	return Date.parse(`${day}${hours}:${minutes}:${seconds}.${millis}Z`);
}

function idsAmong(all: string[]): string[] {
	return all.flatMap((name) => (name.endsWith(META) ? [name.slice(0, -META.length)] : []));
}

/** The ids of the subagents whose files are in `dir`. */
export function subagentIds(dir: string): string[] {
	return idsAmong(names(dir));
}

/** The subagents whose files are in `dir`, oldest first, as they stand when none of them runs. */
export function listSubagents(dir: string): Subagent[] {
	const all = names(dir);
	const agents: Subagent[] = [];
	for (const id of idsAmong(all)) {
		const launch = readLaunch(dir, id);
		if (!launch) continue;
		const session = all.find((name) => name.endsWith(`_${id}.jsonl`));
		const { size, mtimeMs } = statSync(join(dir, session ?? `${id}${META}`));
		// An agent without a session file ended before its first message.
		const error = session ? failure(join(dir, session), size) : STOPPED;
		agents.push({
			id,
			type: launch.agentType,
			description: launch.description,
			status: error === undefined ? "completed" : "failed",
			model: launch.model,
			startedAt: (session && createdAt(session)) || mtimeMs,
			endedAt: mtimeMs,
			error,
			toolCallId: undefined,
		});
	}
	return agents.sort((a, b) => a.startedAt - b.startedAt);
}
