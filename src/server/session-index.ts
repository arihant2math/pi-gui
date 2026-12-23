// The index of every session on disk, for the rail and the session search.
//
// It answers at once from the files' headers, reads the files themselves in the background, newest first, and
// follows the sessions directory afterwards. What a host says of its open session lies over what the file says.

import { type FSWatcher, mkdirSync, readdirSync, watch } from "node:fs";
import { join } from "node:path";
import type { SessionMatch, SessionSummary } from "../protocol/methods.ts";
import { canSettle } from "../protocol/settled.ts";
import { matchSession, type ParsedSearch, parseSearchQuery } from "./pi-internal.ts";
import { readHeader, readMore, type SessionRow } from "./session-file.ts";
import type { SettledMark, SettledMarks } from "./settled-marks.ts";

/** What a host says of its session while it has it open. */
export type LiveSummary = Partial<SessionSummary> & { id: string };

const batchSize = 100;
const settleMs = 150;
const mostMatches = 50;
/** How much of a first message a row carries: enough for one line of the rail. */
const firstWords = 200;

function summaryOf(row: SessionRow, mark: SettledMark | undefined): SessionSummary {
	const { info } = row;
	const back = Math.max(row.resumedAt ?? 0, mark !== undefined && "activeAt" in mark ? mark.activeAt : 0);
	return {
		id: info.id,
		file: info.path,
		cwd: info.cwd,
		name: info.name,
		firstMessage: info.firstMessage.slice(0, firstWords) || undefined,
		createdAt: info.created.getTime(),
		modifiedAt: info.modified.getTime(),
		messageCount: row.read > 0 ? info.messageCount : undefined,
		parentFile: info.parentSessionPath,
		settledAt: mark !== undefined && "settledAt" in mark ? mark.settledAt : undefined,
		activeAt: back || undefined,
		status: undefined,
	};
}

/** The text around the first place the search hit a message. */
function excerptOf(text: string, parsed: ParsedSearch): string | undefined {
	let at = -1;
	if (parsed.regex) at = text.search(parsed.regex);
	else {
		const lower = text.toLowerCase();
		for (const token of parsed.tokens) {
			at = lower.indexOf(token.value.toLowerCase());
			if (at !== -1) break;
		}
	}
	if (at === -1) return undefined;
	const start = Math.max(0, at - 60);
	const end = Math.min(text.length, at + 140);
	const words = text.slice(start, end).replace(/\s+/g, " ").trim();
	return `${start > 0 ? "…" : ""}${words}${end < text.length ? "…" : ""}`;
}

/** Every session file under one sessions directory, kept current. */
export class SessionIndex {
	private readonly changed: (upserts: SessionSummary[], removed: string[]) => void;
	private readonly marks: SettledMarks;
	private readonly rows = new Map<string, SessionRow>();
	private readonly live = new Map<string, LiveSummary>();
	private readonly unread = new Set<string>();
	private readonly settling = new Map<string, NodeJS.Timeout>();
	private reading: Promise<void> | undefined;
	private readonly watcher: FSWatcher;
	/** Settles once every file found at the start was read whole. */
	readonly complete: Promise<void>;

	constructor(root: string, marks: SettledMarks, changed: (upserts: SessionSummary[], removed: string[]) => void) {
		this.marks = marks;
		this.changed = changed;
		mkdirSync(root, { recursive: true });
		// pi keeps one folder of sessions per project; a custom session directory holds the files themselves.
		for (const entry of readdirSync(root, { withFileTypes: true })) {
			if (entry.name.endsWith(".jsonl")) this.addHeader(join(root, entry.name));
			else if (entry.isDirectory() || entry.isSymbolicLink()) {
				try {
					for (const name of readdirSync(join(root, entry.name))) {
						if (name.endsWith(".jsonl")) this.addHeader(join(root, entry.name, name));
					}
				} catch {
					// Not a folder after all, or not readable: it holds no sessions the index can show.
				}
			}
		}
		const newestFirst = [...this.rows.values()].sort((a, b) => b.info.modified.getTime() - a.info.modified.getTime());
		for (const row of newestFirst) this.unread.add(row.info.path);
		this.complete = this.read();
		this.watcher = watch(root, { recursive: true }, (_event, name) => {
			if (name?.endsWith(".jsonl")) this.look(join(root, name));
		});
		// A directory that goes away ends the following, not the server.
		this.watcher.on("error", () => {});
	}

	/** Every session, in no order. */
	list(): SessionSummary[] {
		return [...this.rows.values()].map((row) => this.summary(row));
	}

	/** One session by its id. */
	get(id: string): SessionSummary | undefined {
		const row = this.row(id);
		return row && this.summary(row);
	}

	/** The best matches of a search as pi's session picker runs it, in one folder when `cwd` is given. */
	async search(query: string, cwd: string | undefined): Promise<SessionMatch[]> {
		await this.complete;
		const parsed = parseSearchQuery(query);
		if (parsed.error) return [];
		const hits: { row: SessionRow; score: number }[] = [];
		for (const row of this.rows.values()) {
			if (cwd !== undefined && row.info.cwd !== cwd) continue;
			const match = matchSession(row.info, parsed);
			if (match.matches) hits.push({ row, score: match.score });
		}
		hits.sort((a, b) => a.score - b.score || b.row.info.modified.getTime() - a.row.info.modified.getTime());
		return hits.slice(0, mostMatches).map(({ row }) => ({
			session: this.summary(row),
			excerpt: excerptOf(row.info.allMessagesText, parsed),
		}));
	}

	/** Lay what a host says of its session over what its file says. */
	merge(summary: LiveSummary): void {
		this.live.set(summary.id, { ...this.live.get(summary.id), ...summary });
		const row = this.row(summary.id);
		if (row) this.changed([this.summary(row)], []);
		else if (summary.file) this.look(summary.file);
	}

	/** Forget what a host said of a session: its host is gone. */
	forget(id: string): void {
		if (!this.live.delete(id)) return;
		const session = this.get(id);
		if (session) this.changed([session], []);
	}

	/** Settle a session, or bring it back. */
	settle(id: string, settled: boolean): void {
		const session = this.get(id);
		if (!session) throw new Error("That session isn't here any more.");
		if (settled && !canSettle(session.status)) throw new Error("It is still at work.");
		this.marks.set(id, settled ? { settledAt: Date.now() } : { activeAt: Date.now() });
		const after = this.get(id);
		if (after) this.changed([after], []);
	}

	/** Forget whether a session was settled: it is deleted. */
	unmark(id: string): void {
		this.marks.set(id, undefined);
	}

	/** Look at a file again now, and wait until the index shows it as it is. */
	async refresh(file: string): Promise<void> {
		clearTimeout(this.settling.get(file));
		this.settling.delete(file);
		this.unread.add(file);
		await this.read();
	}

	/** Stop following the directory. */
	close(): void {
		this.watcher.close();
		for (const timer of this.settling.values()) clearTimeout(timer);
	}

	private row(id: string): SessionRow | undefined {
		for (const row of this.rows.values()) if (row.info.id === id) return row;
		return undefined;
	}

	private summary(row: SessionRow): SessionSummary {
		// Before a file's first read its times are the file system's, which a rename moves too: they bring nothing back.
		const mark = this.marks.of(row.info.id, row.lastActivity);
		return { ...summaryOf(row, mark), ...this.live.get(row.info.id) };
	}

	private addHeader(file: string): SessionRow | undefined {
		const row = readHeader(file);
		if (row) this.rows.set(file, row);
		return row;
	}

	/** A file changed: read it once it has been quiet for a moment, so a burst of writes is read once. */
	private look(file: string): void {
		clearTimeout(this.settling.get(file));
		this.settling.set(
			file,
			setTimeout(() => void this.refresh(file), settleMs),
		);
	}

	/** Read the unread files one after another, telling pages in batches. One reader, so no row is read twice at once. */
	private read(): Promise<void> {
		this.reading ??= this.readAll().then(() => {
			this.reading = undefined;
			if (this.unread.size > 0) return this.read();
		});
		return this.reading;
	}

	private async readAll(): Promise<void> {
		let upserts: SessionSummary[] = [];
		let removed: string[] = [];
		const tell = () => {
			if (upserts.length + removed.length > 0) this.changed(upserts, removed);
			upserts = [];
			removed = [];
		};
		for (const file of this.unread) {
			this.unread.delete(file);
			const known = this.rows.get(file);
			try {
				const row = known ?? this.addHeader(file);
				if (!row) continue;
				await readMore(row);
				upserts.push(this.summary(row));
			} catch {
				// The file is gone, or cannot be read any more.
				if (this.rows.delete(file) && known) removed.push(known.info.id);
			}
			if (upserts.length + removed.length >= batchSize) tell();
		}
		tell();
	}
}
