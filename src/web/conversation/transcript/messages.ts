// The transcript's texts. From Pi Roam's plugins/transcript/messages.ts where the words are the same.

/** A time of day, 24-hour: 14:05. */
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "long" });
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const DAY_IN_YEAR = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const NUMBER = new Intl.NumberFormat();

/** `why` ending as a sentence does. */
function sentence(why: string): string {
	return /[.!?]$/.test(why) ? why : `${why}.`;
}

/** The transcript's texts, by key. */
export const messages = {
	conversation: "Conversation",
	loadingConversation: "Loading the conversation…",
	conversationFailed: "Couldn't load the conversation.",
	retry: "Retry",
	start: "Start of conversation",
	toEnd: "Scroll to the end",
	copyAnswer: "Copy answer",
	copied: "Copied",
	thought: "Thought",
	thinking: "Thinking…",
	/** At detail 1, an answer's text that calls follow, a step of its run. */
	noted: "Wrote a note",
	working: "Working…",
	steps: (count: number) => (count === 1 ? "1 step" : `${NUMBER.format(count)} steps`),
	failures: (count: number) => (count === 1 ? "1 failed" : `${NUMBER.format(count)} failed`),
	elapsed: (seconds: number) =>
		seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`,

	compacted: "Context compacted",
	/** A settled marker as a button: its words, then what it opens. */
	compactedLabel: "Context compacted, show summary",
	/** What a compaction did, above its summary: the context's size before it, and what stayed as it was. */
	compactedFrom: (tokens: number, kept: number) =>
		`Compacted from ${NUMBER.format(tokens)} tokens. ${
			kept === 0
				? "Nothing before it was kept as it was."
				: kept === 1
					? "The last message before it was kept as it was."
					: `The last ${NUMBER.format(kept)} messages before it were kept as they were.`
		}`,
	filesRead: "Files read",
	filesChanged: "Files changed",
	branchSummary: "Branch summary",
	branchSummaryLabel: "Branch summary, show it",
	compacting: "Compacting context…",
	autoCompacting: "Compacting context automatically…",
	overflowCompacting: "The context overflowed. Compacting it…",
	summarizingBranch: "Summarizing the branch…",
	compactionCancelled: "Compaction canceled",
	autoCompactionCancelled: "Automatic compaction canceled",
	cancel: "Cancel",
	cancelCompaction: "Cancel compaction",
	cancelSummary: "Cancel the summary",
	stopped: "Stopped",
	switchedTo: "Switched to",
	thinkingLevel: (level: string) => `Thinking level: ${level}`,
	skill: (name: string) => `Skill: ${name}`,

	answerFailed: "The answer failed",
	signIn: "Sign in",
	summaryFailed: "The summary failed",
	answerCut: "The answer was cut off at the model's output limit",
	compactionFailed: "Couldn't compact the context",
	tryingAgain: (seconds: number, attempt: number, of: number) =>
		`${seconds <= 0 ? "Trying again now" : `Trying again in ${seconds}s`} (${attempt} of ${of})`,
	didntWork: (what: string, why: string) => `${what} didn't work: ${sentence(why)}`,

	queuedSteer: "Queued (steer)",
	queuedFollowUp: "Queued (follow-up)",
	queuedHeld: "Queued (after compaction)",
	editQueued: "Edit",
	cancelQueued: "Cancel",

	terminal: "Terminal",
	running: "Running…",
	exitCode: (code: number) => `exit ${code}`,
	cancelled: "canceled",
	notInContext: "Not sent to the model",
	wholeOutput: (path: string) => `The whole output is in ${path}`,
	stop: "Stop",
	stopCommand: "Stop the command",
	earlier: "Earlier messages",

	you: "You",
	message: "message",
	showMore: "Show more",
	showLess: "Show less",
	sentToday: (at: number) => CLOCK.format(at),
	sentYesterday: (at: number) => `Yesterday ${CLOCK.format(at)}`,
	sentThisWeek: (at: number) => `${WEEKDAY.format(at)} ${CLOCK.format(at)}`,
	sentThisYear: (at: number) => `${DAY.format(at)}, ${CLOCK.format(at)}`,
	sentBefore: (at: number) => `${DAY_IN_YEAR.format(at)}, ${CLOCK.format(at)}`,

	imageOf: (index: number, count: number) => `Image ${index} of ${count}`,
	morePictures: (count: number) => `+${NUMBER.format(count)}`,
	pictureFailed: "Couldn't load the picture.",
	pictureCount: (index: number, count: number) => `${NUMBER.format(index)} of ${NUMBER.format(count)}`,
	pictureActions: "Actions",
	pictureDownload: "Download",
	pictureClose: "Close",
	picturePrevious: "Previous image",
	pictureNext: "Next image",

	dropToAttach: "Drop pictures to attach",

	transcript: "Transcript",
	detail: "Detail level",
	detailHint: "How much of each turn the transcript shows",
	detailLevel: (level: 1 | 2 | 3 | 4): string =>
		level === 1 ? "Answers only" : level === 2 ? "Standard" : level === 3 ? "With thinking" : "Every step",
};
