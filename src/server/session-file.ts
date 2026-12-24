// What the index shows of one session file: its header at once, the rest read as the file grows.
//
// A row holds pi's own `SessionInfo`, filled the way `SessionManager.list` fills it, so pi's search matches it as is.
// Session files only grow, so a row remembers how far it was read and a later read takes only what was added.

import { closeSync, createReadStream, openSync, readFileSync, readSync, statSync } from "node:fs";
import type { SessionInfo } from "@earendil-works/pi-coding-agent";
import { isSettledMark, SETTLED } from "../host/settled.ts";

/** How long a session stays active with nothing said in it; the page settles it by the same week (web/rail/settled.ts). */
const SETTLE_AFTER_MS = 7 * 24 * 3_600_000;

/** One session file in the index. */
export interface SessionRow {
	info: SessionInfo;
	/** Bytes of the file already read into `info`; zero until its first whole read. */
	read: number;
	/** When the person or the model last wrote, which is how pi orders sessions. */
	lastActivity: number | undefined;
	/** When the person settled it, while nothing was said in it since. */
	settledAt: number | undefined;
	/** When it last came back: the person brought it back, or somebody wrote in it settled, by hand or by a week's silence. */
	resumedAt: number | undefined;
}

function firstLine(file: string, bytes: number): string {
	const fd = openSync(file, "r");
	try {
		const buffer = Buffer.alloc(bytes);
		const length = readSync(fd, buffer, 0, bytes, 0);
		const end = buffer.indexOf(10);
		// A header longer than the first read (a very long folder name) gets pi's own limit.
		if (end === -1 && length === bytes && bytes < 1 << 20) return firstLine(file, 1 << 20);
		return buffer.toString("utf8", 0, end === -1 ? length : end);
	} finally {
		closeSync(fd);
	}
}

/** A row from a file's header alone, or nothing when the file is not a session. */
export function readHeader(file: string): SessionRow | undefined {
	try {
		const stats = statSync(file);
		const header: unknown = JSON.parse(firstLine(file, 4096));
		if (typeof header !== "object" || header === null) return undefined;
		const { type, id, cwd, timestamp, parentSession } = header as Record<string, unknown>;
		if (type !== "session" || typeof id !== "string") return undefined;
		const created = new Date(typeof timestamp === "string" ? timestamp : Number.NaN);
		return {
			info: {
				path: file,
				id,
				cwd: typeof cwd === "string" ? cwd : "",
				name: undefined,
				parentSessionPath: typeof parentSession === "string" ? parentSession : undefined,
				created: Number.isNaN(created.getTime()) ? stats.birthtime : created,
				modified: stats.mtime,
				messageCount: 0,
				firstMessage: "",
				allMessagesText: "",
			},
			read: 0,
			lastActivity: undefined,
			settledAt: undefined,
			resumedAt: undefined,
		};
	} catch {
		return undefined;
	}
}

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((part) => part?.type === "text" && typeof part.text === "string")
		.map((part) => part.text)
		.join(" ");
}

function addLine(row: SessionRow, line: string): void {
	let entry: {
		type?: unknown;
		name?: unknown;
		timestamp?: unknown;
		customType?: unknown;
		data?: unknown;
		message?: Record<string, unknown>;
	};
	try {
		entry = JSON.parse(line);
	} catch {
		return;
	}
	const { info } = row;
	if (entry?.type === "session_info") info.name = (typeof entry.name === "string" && entry.name.trim()) || undefined;
	if (entry?.type === "custom" && entry.customType === SETTLED && isSettledMark(entry.data)) {
		row.settledAt = "settledAt" in entry.data ? entry.data.settledAt : undefined;
		if ("activeAt" in entry.data) row.resumedAt = entry.data.activeAt;
	}
	if (entry?.type !== "message") return;
	info.messageCount++;
	const message = entry.message;
	if (message?.role !== "user" && message?.role !== "assistant") return;
	const at = typeof message.timestamp === "number" ? message.timestamp : Date.parse(String(entry.timestamp));
	if (!Number.isNaN(at)) {
		const settled = row.settledAt !== undefined || at - (row.lastActivity ?? at) > SETTLE_AFTER_MS;
		// The first word written in a settled session brings it back, and it keeps that place.
		if (settled) row.resumedAt = at;
		row.settledAt = undefined;
		row.lastActivity = Math.max(row.lastActivity ?? 0, at);
	}
	const text = textOf(message.content);
	if (!text) return;
	info.allMessagesText = info.allMessagesText ? `${info.allMessagesText} ${text}` : text;
	if (!info.firstMessage && message.role === "user") info.firstMessage = text;
}

function modifiedOf({ info, lastActivity }: SessionRow): Date {
	return lastActivity === undefined ? info.created : new Date(lastActivity);
}

/** Read what the file gained since the row was last read. A file that shrank was rewritten and is read again. */
export async function readMore(row: SessionRow): Promise<void> {
	if (statSync(row.info.path).size < row.read) Object.assign(row, readHeader(row.info.path));
	const { info } = row;
	let pending: Buffer[] = [];
	for await (const chunk of createReadStream(info.path, { start: row.read, highWaterMark: 1 << 20 })) {
		let from = 0;
		for (let end = chunk.indexOf(10); end !== -1; end = chunk.indexOf(10, from)) {
			pending.push(chunk.subarray(from, end));
			const line = Buffer.concat(pending);
			pending = [];
			from = end + 1;
			// Only whole lines count as read: a line still being written is taken next time.
			row.read += line.length + 1;
			addLine(row, line.toString("utf8"));
		}
		pending.push(chunk.subarray(from));
	}
	info.modified = modifiedOf(row);
}

/** Read a file nothing was read of yet at once, the server waiting; one that cannot be read keeps its header's row. */
export function readNow(row: SessionRow): void {
	let bytes: Buffer;
	try {
		bytes = readFileSync(row.info.path);
	} catch {
		return;
	}
	for (let end = bytes.indexOf(10); end !== -1; end = bytes.indexOf(10, row.read)) {
		addLine(row, bytes.toString("utf8", row.read, end));
		row.read = end + 1;
	}
	row.info.modified = modifiedOf(row);
}
