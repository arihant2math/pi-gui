// The words of the tool cards and the Steps pane. From Pi Roam's plugins/tools/messages.ts and its transcript's
// messages.ts, kept where they apply; a card's verb stands apart from its object (`Label`), so it is one word here.

const NUMBER = new Intl.NumberFormat();

/** Where a part of a run's summary stands: "Ran 2 commands" first, "…, ran 2 commands" later. */
type Place = "first" | "later";

/** A summary's part: `verb` in its place's case, then one thing (`one`) or `count` of them (`many`). */
function part(verb: string, one: string, many: string): (count: number, place: Place) => string {
	return (count, place) =>
		`${place === "first" ? verb : verb.toLowerCase()} ${count === 1 ? one : `${NUMBER.format(count)} ${many}`}`;
}

/** The tool cards' and the Steps pane's texts, by key. */
export const messages = {
	// A call's line while it runs and after, before the command it runs, the pattern it searches or the path it acts on.
	running: "Running",
	ran: "Ran",
	searching: "Searching",
	searched: "Searched",
	reading: "Reading",
	read: "Read",
	writing: "Writing",
	wrote: "Wrote",
	editing: "Editing",
	edited: "Edited",
	listing: "Listing",
	listed: "Listed",
	used: "Used",
	// A file tool's call that names no file.
	readingNothing: "Reading a file",
	readNothing: "Read a file",
	writingNothing: "Writing a file",
	wroteNothing: "Wrote a file",
	editingNothing: "Editing a file",
	editedNothing: "Edited a file",
	runningScript: "Running a script",
	ranScript: "Ran a script",
	/** A script's calls: beside its words, and with those that failed over their list. */
	calls: (count: number, failed = 0) =>
		`${count === 1 ? "1 call" : `${NUMBER.format(count)} calls`}${failed === 0 ? "" : `, ${NUMBER.format(failed)} failed`}`,
	// A run's steps that are no calls.
	thinking: "Thinking…",
	thought: "Thought",
	noted: "Wrote a note",
	// A run's summary, one part per tool.
	ranCommands: part("Ran", "a command", "commands"),
	readFiles: part("Read", "a file", "files"),
	wroteFiles: part("Wrote", "a file", "files"),
	editedFiles: part("Edited", "a file", "files"),
	listedFolders: part("Listed", "a folder", "folders"),
	ranScripts: part("Ran", "a script", "scripts"),
	searchedTimes: (count: number, place: Place) =>
		`${place === "first" ? "Searched" : "searched"} ${count === 1 ? "once" : `${NUMBER.format(count)} times`}`,
	/** A tool without a summary of its own: "Used web_fetch 3 times", "…, used web_fetch". */
	usedTool: (tool: string, count: number, place: Place) =>
		`${place === "first" ? "Used" : "used"} ${tool}${count === 1 ? "" : ` ${NUMBER.format(count)} times`}`,
	joined: (parts: readonly string[]) => parts.join(", "),
	// A step's second line.
	readLines: (from: number, to: number) => `Lines ${from}–${to}`,
	readFrom: (from: number) => `From line ${from}`,
	/** An MCP tool by its server: "radius: web_search". */
	serverTool: (server: string, tool: string) => `${server}: ${tool}`,
	// How a call ended otherwise than well, at the end of its step's title.
	exitCode: (code: number) => `exit ${code}`,
	timedOut: "timed out",
	aborted: "aborted",
	failed: "failed",
	stopped: "stopped",
	/** How long a step's call ran: milliseconds below a second, tenths below ten, then whole seconds and minutes. */
	stepTime: (ms: number) =>
		ms < 1000
			? `${Math.round(ms)}ms`
			: ms < 10_000
				? `${(Math.floor(ms / 100) / 10).toFixed(1)}s`
				: ms < 60_000
					? `${Math.floor(ms / 1000)}s`
					: `${Math.floor(ms / 60_000)}m ${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}s`,
	// A step's blocks: their labels, their copy button, their toggle.
	terminal: "Terminal",
	changes: "Changes",
	content: "Content",
	script: "Script",
	/** Under a script, the way to the terminal it ran in. */
	showInKernel: "Show in kernel",
	/** A script still running at its timeout: the background task it goes on as. */
	continuesAs: "Continues as a background task",
	input: "Input",
	output: "Output",
	error: "Error",
	images: (count: number) => (count === 1 ? "Picture" : "Pictures"),
	copy: "Copy",
	showAllLines: (count: number) => (count === 1 ? "Show all" : `Show all ${NUMBER.format(count)} lines`),
	showFirstLines: (count: number) => `Show the first ${count} lines`,
	showLastLines: (count: number) => `Show the last ${count} lines`,
	/** Closes a block of fewer lines, cut for how high they wrap. */
	showLess: "Show less",
	// Quiet lines under a step's blocks.
	fullOutput: (path: string) => `The whole output is in ${path}`,
	outputStartCut: "The start of the output wasn't kept.",
	linesOf: (from: number, to: number, total: number) => `Lines ${from}–${to} of ${NUMBER.format(total)}`,
	matchLimit: (count: number) => `Stopped at the first ${NUMBER.format(count)} matches.`,
	fileLimit: (count: number) => `Stopped at the first ${NUMBER.format(count)} files.`,
	entryLimit: (count: number) => `Stopped at the first ${NUMBER.format(count)} entries.`,
	restCut: "The rest was cut off.",
	nothingFound: "Nothing found.",
	emptyFile: "The file is empty.",
	emptyFolder: "The folder is empty.",
	noOutput: "No output.",
	runningNow: "Running…",
	// A file tool that failed, with the path it named.
	noSuchFile: (path: string) => `No such file: ${path}`,
	noPermission: (path: string) => `No permission: ${path}`,
	isFolder: (path: string) => `A folder, not a file: ${path}`,
	// The Steps pane.
	steps: "Steps",
	stepsEmpty: "Press a run of the agent's work in the transcript to see its steps.",
};
