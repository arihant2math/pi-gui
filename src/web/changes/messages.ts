// The words of the Changes pane, its comments, and the comments a person sent as the transcript shows them. After Pi
// Roam's plugins/vcs/messages.ts.

import type { FileStatus } from "../../protocol/changes.ts";

const number = new Intl.NumberFormat();

const short = new Intl.NumberFormat(undefined, {
	maximumFractionDigits: 1,
	maximumSignificantDigits: 3,
	roundingPriority: "lessPrecision",
	useGrouping: false,
});

const STATUSES: Record<FileStatus, string> = {
	added: "Added",
	modified: "Modified",
	deleted: "Deleted",
	renamed: "Renamed",
	copied: "Copied",
	typechange: "Type changed",
};

/** Every string of this area, by key. */
export const messages = {
	title: "Changes",
	open: "Show changes",
	loading: "Loading…",
	refresh: "Refresh",
	noRepository: (folder: string) => `${folder} is in no git repository.`,
	/** The comparison target beside the branch: feature → main. */
	branchBase: (base: string) => `→ ${base}`,
	detached: "Detached",
	noBase: "No base branch found",
	// The range picker's entries.
	allChanges: "All changes",
	uncommitted: "Uncommitted",
	/** The switch between the uncommitted changes and the branch's. */
	scope: "Changes to show",
	branchScope: "Branch",
	allCommits: (count: number) => `Show all ${count} commits`,
	commits: (count: number) => (count === 1 ? "1 commit" : `${count} commits`),
	stackCut: "Older commits aren't listed.",
	pickHint: "Click a revision to see it alone, Shift-click another to see a span.",
	/** The summary line over the files. */
	filesChanged: (count: number) => (count === 1 ? "1 file changed" : `${count} files changed`),
	filesCut: "More files changed than are listed.",
	/** The navigator's name, and a folder's count of changed files in the file list. */
	files: "Files",
	addedLines: (count: number) => `Added: ${number.format(count)}`,
	removedLines: (count: number) => `Removed: ${number.format(count)}`,
	fileCount: (count: number) => (count === 1 ? "1 file" : `${number.format(count)} files`),
	manyFiles: "Many files changed: pick one in the file list to see its diff.",
	foldersInList: "New folders of many files are in the file list: pick a file there to see its diff.",
	allFiles: "All files",
	/** A patch too large to draw unasked, by its size in KB. */
	largeDiff: (size: number) => `This diff is large (${number.format(size)} KB).`,
	showDiff: "Show diff",
	noChanges: "Nothing changed in this range.",
	unified: "Unified",
	split: "Split",
	layout: "Layout",
	allLines: "All lines",
	allLinesFor: (path: string) => `All lines in ${path}`,
	collapse: "Collapse",
	expand: "Expand",
	viewed: "Viewed",
	binary: "Binary file: no text to show.",
	patchCut: "This diff is too large to show whole: it ends here.",
	renamedFrom: (path: string) => `Renamed from ${path}`,
	noTextChange: "No change of the text (mode or name only).",
	noNewline: "No newline at end of file",
	/** A file's status, as the title of its letter. */
	status: (status: FileStatus) => STATUSES[status],
	/** A comment form's heading and a line number's label, commenting on line `from` or lines `from` to `to`. */
	commentOn: (from: number, to: number) => (to > from ? `Comment on lines ${from}–${to}` : `Comment on line ${from}`),
	/** Where a comment is, alone (a comment's card, a sent comment). */
	lines: (from: number, to: number) => (to > from ? `lines ${from}–${to}` : `line ${from}`),
	commentLabel: "Your comment",
	cancel: "Cancel",
	save: "Save",
	showMore: "Show more",
	showLess: "Show less",
	edit: "Edit",
	remove: "Remove",
	draft: "Draft",
	outdated: "Outdated",
	send: (count: number) => (count === 1 ? "Send 1 comment" : `Send ${count} comments`),
	sendHint: "Your comments are drafts until you send them to the agent.",
	elsewhere: "Comments on files not in this range",
	/** The transcript's message of sent comments. */
	sentComments: (count: number) => (count === 1 ? "1 review comment" : `${count} review comments`),
	you: "You",
	message: "message",
};

/** A line count in the file tree: 1,000 and more shortened to K and M. */
export function treeLineCount(count: number): string {
	if (count < 1_000) return String(count);
	// 999.5K rounds to 1M, not 1000K.
	return count < 999_500 ? `${short.format(count / 1_000)}K` : `${short.format(count / 1_000_000)}M`;
}
