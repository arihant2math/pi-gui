// Noticing that somebody else writes to a session's file: pi in a terminal with the same session open, or the host of
// another pi-gui server. pi keeps no lock on the file and each writer adds to it without reading what the other added,
// so the conversation can come apart into two branches. This only notices it; the person decides which one to close.
//
// A session's file gains one line per entry. So the file's lines are counted as it grows, and compared with the
// entries the session itself holds.

import { closeSync, openSync, readSync, statSync } from "node:fs";

/** The lines of one session's file, counted against the session's own entries. */
export class OtherWriter {
	private size = 0;
	private lines = 0;
	/** The lines the file has beyond the session's entries while nobody else writes: its header, and any pi could not read. */
	private readonly beyond: number;

	/** `file` and `entries` as the session has them right after it read the file, or before it first writes one. */
	constructor(file: string | undefined, entries: number) {
		this.beyond = this.count(file) ? this.lines - entries : 1;
	}

	/** Whether `file` has gained lines that are not among the session's `entries`. */
	wrote(file: string | undefined, entries: number): boolean {
		return this.count(file) && this.lines - entries > this.beyond;
	}

	/** Count the lines the file gained since it was last counted; false while there is no file. */
	private count(file: string | undefined): boolean {
		let fd: number;
		try {
			fd = openSync(file ?? "", "r");
		} catch {
			return false;
		}
		try {
			const { size } = statSync(file as string);
			// A file that shrank was written anew, as pi does when it brings an old one up to date.
			if (size < this.size) this.size = this.lines = 0;
			const added = Buffer.alloc(size - this.size);
			readSync(fd, added, 0, added.length, this.size);
			for (let at = added.indexOf(10); at !== -1; at = added.indexOf(10, at + 1)) this.lines++;
			this.size = size;
			return true;
		} finally {
			closeSync(fd);
		}
	}
}
