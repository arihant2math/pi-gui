// The texts of the session tree, of forking and cloning, and of compacting on request.

const NUMBER = new Intl.NumberFormat();
const TOKENS = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 0 });
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const DAY_IN_YEAR = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

/** `why` ending as a sentence does. */
function sentence(why: string): string {
	return /[.!?]$/.test(why) ? why : `${why}.`;
}

/** The tree's texts, by key. */
export const messages = {
	tree: "Tree",
	sessionTree: "Session tree",

	/** A row's words where its entry's own text doesn't say what it is. */
	stoppedAnswer: "Stopped",
	noText: "No text",
	pictures: (count: number) => (count === 1 ? "1 picture" : `${NUMBER.format(count)} pictures`),
	skill: (name: string) => `Skill: ${name}`,
	systemPrompt: "System prompt",
	compacted: (tokens: number) => `Context compacted from ${TOKENS.format(tokens)} tokens`,
	branchSummary: "Branch summary",
	switchedTo: (model: string) => `Switched to ${model}`,
	thinkingLevel: (level: string) => `Thinking level: ${level}`,
	savedState: "Saved state",
	backgroundTask: "Background task",
	otherEntry: "Other entry",
	contextOmitted: "Left an entry out of the context",
	contextReplaced: "Replaced an entry in the context",
	labelSet: (label: string) => `Labeled “${label}”`,
	labelRemoved: "Label removed",
	sessionNamed: (name: string) => `Session named “${name}”`,
	sessionUnnamed: "Session name removed",

	here: "You're here",
	hidden: (count: number) => (count === 1 ? "1 entry folded" : `${NUMBER.format(count)} entries folded`),
	fold: "Fold this branch",
	unfold: "Unfold this branch",
	labelTime: (at: number, now: number) => {
		const then = new Date(at);
		const today = new Date(now);
		if (then.toDateString() === today.toDateString()) return CLOCK.format(at);
		const day = (then.getFullYear() === today.getFullYear() ? DAY : DAY_IN_YEAR).format(at);
		return `${day}, ${CLOCK.format(at)}`;
	},

	search: "Search the tree",
	filter: "Filter",
	filterName: {
		default: "Default",
		"no-tools": "No tools",
		"user-only": "Your messages",
		"labeled-only": "Labeled",
		all: "Everything",
	},
	showLabelTimes: "Show label times",
	hideLabelTimes: "Hide label times",

	noEntries: "No entries in this session yet.",
	nothingFound: "Nothing found",
	noLabels: "No labeled entries.",
	nothingShown: "Nothing to show with this filter.",

	goHere: "Go here",
	editAndResend: "Edit and resend",
	forkFromHere: "Fork from here",
	editLabel: "Edit label…",
	addLabel: "Add label…",
	removeLabel: "Remove label",
	copyText: "Copy text",
	entryActions: "Actions",
	labelField: "Label",
	labelPlaceholder: "Label",

	alreadyHere: "You're already here.",
	draftKept: "Your draft wasn't replaced.",
	notLive: "The session is still starting.",
	busyCompacting: "Wait for the compaction to end.",
	busySummarizing: "Wait for the branch summary to end.",
	navigationRefused: "The move was canceled.",
	summaryCancelled: "Summary canceled. Nothing moved.",
	copied: "Copied",
	nothingToCopy: "This entry has no text to copy.",
	couldntLabel: (why: string) => `Couldn't save the label. ${sentence(why)}`,
	couldntCopy: (why: string) => `Couldn't copy the text. ${sentence(why)}`,
	couldntFork: (why: string) => `Couldn't fork from here. ${sentence(why)}`,
	couldntCompact: (why: string) => `Couldn't compact the context. ${sentence(why)}`,

	/** pi's question on leaving a branch. */
	leaveQuestion: "Summarize the branch you're leaving?",
	noSummary: "No summary",
	summarize: "Summarize",
	withInstructions: "With instructions…",
	instructions: "Instructions for the summary",
	instructionsPlaceholder: "What should the summary focus on?",
	back: "Back",
	cancel: "Cancel",
	summarizing: "Summarizing the branch…",
	cancelSummary: "Cancel the summary",

	showTree: "Show session tree",
	fork: "Fork…",
	forkChip: "Fork from",
	forkPlaceholder: "Search your messages",
	clone: "Clone session",
	compact: "Compact context…",
	compactChip: "Compact",
	compactPlaceholder: "Instructions for the summary (optional)",
	compactNow: "Compact the context",
	compactWith: (instructions: string) => `Summary instructions: ${instructions}`,

	slashTree: "Show the session tree",
	slashFork: "Start a new session from an earlier message",
	slashClone: "Copy this session at the current position",
	slashCompact: "Compact the context",
	compactHint: "[instructions]",

	noForkPoints: "No messages to fork from.",
	notSaved: "Nothing to fork from until Pi answers.",
	nothingToClone: "Nothing to clone yet.",
	onAnotherBranch: "On another branch",
	forkRefused: "The fork was canceled.",
	loading: "Loading…",
	couldntLoadMessages: "Couldn't load the messages.",

	/** Tree commands, as the keys editor and the command menu list them. */
	filterDefault: "Tree filter: default",
	filterNoTools: "Tree filter: no tools",
	filterUserOnly: "Tree filter: your messages",
	filterLabeledOnly: "Tree filter: labeled",
	filterAll: "Tree filter: everything",
	filterNext: "Tree filter: next",
	filterPrevious: "Tree filter: previous",
	foldOrUp: "Fold branch or go up",
	unfoldOrDown: "Unfold branch or go down",
	editLabelCommand: "Edit entry label",
	toggleLabelTimes: "Show or hide label times",
	copyEntry: "Copy entry text",
};
