// Which sessions the person settled, and which they brought back, in a file of pi-gui's own beside pi's: every page and
// device sees the same, and pi's session files stay as pi wrote them. What settles by itself after a week is in no
// file: it follows from the session's own times (protocol/settled.ts).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** What is kept of one session: when it was settled, or when it came back. Never both. */
export type SettledMark = { settledAt: number } | { activeAt: number };

function isMark(value: unknown): value is SettledMark {
	if (typeof value !== "object" || value === null) return false;
	const { settledAt, activeAt } = value as Record<string, unknown>;
	return typeof settledAt === "number" || typeof activeAt === "number";
}

/** The marks of every session, by its id. */
export class SettledMarks {
	private readonly file: string;
	private marks: Map<string, SettledMark>;

	constructor(file: string) {
		this.file = file;
		this.marks = this.read();
	}

	/** A session's mark. `wroteAt` is when something was last said in it: later than its settling, that brings it back. */
	of(session: string, wroteAt: number | undefined): SettledMark | undefined {
		const mark = this.marks.get(session);
		if (mark === undefined || !("settledAt" in mark) || wroteAt === undefined || wroteAt <= mark.settledAt)
			return mark;
		const back = { activeAt: wroteAt };
		this.set(session, back);
		return back;
	}

	/** Keep a session's mark, or forget it. */
	set(session: string, mark: SettledMark | undefined): void {
		// Another server may have written since: the file is read again, and only this session's mark changes.
		this.marks = this.read();
		if (mark === undefined && !this.marks.has(session)) return;
		if (mark === undefined) this.marks.delete(session);
		else this.marks.set(session, mark);
		mkdirSync(dirname(this.file), { recursive: true });
		// Written beside it and moved over it, so the file is whole at every moment.
		const next = `${this.file}.${process.pid}.tmp`;
		writeFileSync(next, `${JSON.stringify(Object.fromEntries(this.marks), null, "\t")}\n`);
		renameSync(next, this.file);
	}

	private read(): Map<string, SettledMark> {
		let text: string;
		try {
			text = readFileSync(this.file, "utf8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map();
			throw error;
		}
		try {
			const marks: unknown = JSON.parse(text);
			return new Map(
				Object.entries(marks ?? {}).filter((entry): entry is [string, SettledMark] => isMark(entry[1])),
			);
		} catch {
			// Not JSON any more: nothing in it can be kept.
			return new Map();
		}
	}
}
