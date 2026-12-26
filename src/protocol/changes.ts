// A repository's changes as the Changes pane reads them, and the review a person sends the agent about them.
// After Pi Roam's plugins/vcs/contract.ts, for git alone and one person: a stack of revisions from the working copy
// back to where the branch left its base, ranges of it, the files a range changed and their patches, and comments on
// lines of those files.

/**
 * One entry of a stack: a commit, or the working copy (`working`: what is not committed yet). `short` is its id as
 * people read it and `title` its first line, both empty for the working copy; `at` is when it was made (the working
 * copy: when the stack was read), in milliseconds since 1970.
 */
export interface Revision {
	revision: string;
	kind: "commit" | "working";
	short: string;
	title: string;
	author: string;
	at: number;
}

/** A repository as a review shows it. */
export interface Stack {
	root: string;
	/** Empty for a detached head. */
	branch: string;
	/** The default branch and where the branch left it; `null`: none found, and the stack reaches back to the root. */
	base: { name: string; revision: string } | null;
	/** From the working copy (first, while it has changes) to the base, newest first. */
	revisions: Revision[];
	/** Older revisions were left out. */
	cut: boolean;
}

/** What a folder is: in no repository, or in one. */
export type StackRead = { kind: "none" } | { kind: "repository"; stack: Stack };

/**
 * A range of a stack: the changes from `from` to `to`, both entries of it and both included (`from` the older or the
 * same). Its diff goes from the revision before `from` to `to` (the working copy as it is on disk).
 */
export interface RevisionRange {
	from: string;
	to: string;
}

/** How a file changed. */
export type FileStatus = "added" | "modified" | "deleted" | "renamed" | "copied" | "typechange";

/** A file a range changed. Its paths count from the repository's root, `/`-separated. */
export interface ChangedFile {
	path: string;
	/** Its path before a rename or a copy. */
	previous?: string;
	status: FileStatus;
	/** Its added and removed lines, 0 for a binary file. */
	additions: number;
	deletions: number;
	binary: boolean;
}

/** A folder a range made that holds many files: one entry with their count, in place of the files. */
export interface NewFolder {
	path: string;
	files: number;
}

/** The files a range changed and the new folders standing for theirs, each in path order. */
export interface ChangedFiles {
	files: ChangedFile[];
	folders: NewFolder[];
	/** More changed than are listed. */
	cut: boolean;
}

/** One file's patch for a range: a unified diff as git writes it; `cut`: too long, and cut at a line. */
export interface FilePatch {
	text: string;
	cut: boolean;
}

/** The side of a diff a comment is on: the old text (removed lines and context) or the new one (added and context). */
export type Side = "old" | "new";

/**
 * A comment on lines `line` to `endLine` (from 1, both included) of one side of a file: the lines' text as the
 * commenter saw them (`quote`), and what they say about them.
 */
export interface ReviewComment {
	path: string;
	side: Side;
	line: number;
	endLine: number;
	quote: string[];
	body: string;
}

/** A person's comments on the changes of the repository at `root`: what they send the agent, and its message's details. */
export interface Review {
	root: string;
	comments: ReviewComment[];
}
