// The transcript's texts. From Pi Roam's plugins/transcript/messages.ts where the words are the same.

/** A time of day, 24-hour: 14:05. */
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "long" });
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const DAY_IN_YEAR = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const NUMBER = new Intl.NumberFormat();
// A notice's numbers: tokens short (45K, 1.2M), dollars to the cent, a small amount to two digits ($0.0012).
const TOKENS = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const CENTS = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const FRACTION = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumSignificantDigits: 2 });

/** What a notice's request cost, after its tokens: nothing below a cent. */
function about(cost: number): string {
	return cost >= 0.01 ? ` (about ${CENTS.format(cost)})` : "";
}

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
	/** After a running call's words while several calls run at once. */
	runningAtOnce: (count: number) => `${NUMBER.format(count)} running`,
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
	signIn: "Sign in…",
	summaryFailed: "The summary failed",
	answerCut: "The answer was cut off at the model's output limit",
	compactionFailed: "Couldn't compact the context",
	tryingAgain: (seconds: number, attempt: number, of: number) =>
		`${seconds <= 0 ? "Trying again now" : `Trying again in ${seconds}s`} (${attempt} of ${of})`,
	couldntCancel: (why: string) => `Couldn't cancel. ${sentence(why)}`,
	couldntEditQueued: (why: string) => `Couldn't edit the queued message. ${sentence(why)}`,
	couldntCancelQueued: (why: string) => `Couldn't cancel the queued message. ${sentence(why)}`,

	cacheMiss: (tokens: number, cost: number, after: "switch" | number | undefined) =>
		`${
			after === undefined
				? "Cache miss"
				: after === "switch"
					? "Cache miss after the model changed"
					: `Cache miss after ${NUMBER.format(after)} minutes idle`
		}: ${TOKENS.format(tokens)} tokens billed again${about(cost)}`,
	cacheWarmed: (cost: number, note: string | undefined) =>
		`Cache warmed${note === undefined ? "" : ` (${note})`}: ${(cost >= 1 ? CENTS : FRACTION).format(cost)}`,
	summaryCost: (of: "compaction" | "branch", tokens: number, cost: number) =>
		`${of === "compaction" ? "Compaction" : "Branch summary"}: ${TOKENS.format(tokens)} tokens billed${about(cost)}`,
	reasoningDropped: (provider: string, what: "thinking" | "reasoning", count: number, reasons: readonly string[]) =>
		`${provider} left out ${
			what === "thinking"
				? count === 1
					? "1 thinking block"
					: `${NUMBER.format(count)} thinking blocks`
				: count === 1
					? "1 reasoning item"
					: `${NUMBER.format(count)} reasoning items`
		}${reasons.length === 0 ? "" : `: ${reasons.join(", ")}`}`,
	extraUsage:
		"You're signed in to Anthropic with a Claude subscription. Use from this app is billed per token as extra usage, not against your plan's limits.",
	manageExtraUsage: "Manage extra usage",

	queuedSteer: "Queued (steer)",
	queuedFollowUp: "Queued (follow-up)",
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

	find: "Find in conversation",
	findPlaceholder: "Find",
	/** Which of the rows that hold what is looked for is shown, of how many. */
	findCount: (at: number, of: number) => `${NUMBER.format(at)} of ${NUMBER.format(of)}`,
	findNone: "Not found",
	findPrevious: "Previous match",
	findNext: "Next match",
	findClose: "Close",
	previousPrompt: "Previous message of yours",
	nextPrompt: "Next message of yours",

	transcript: "Transcript",
	detail: "Detail level",
	detailHint: "How much of each turn the transcript shows",
	detailLevel: (level: 1 | 2 | 3 | 4): string =>
		level === 1 ? "Answers only" : level === 2 ? "Standard" : level === 3 ? "With thinking" : "Every step",
};
