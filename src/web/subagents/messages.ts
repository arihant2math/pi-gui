// The words of the subagents' views: the tools' cards, the summary above the composer, the list and the pane. The
// summary's and the list's are from Pi Roam's plugins/subagents/messages.ts.

const NUMBER = new Intl.NumberFormat();

/** The summary's counts as the language lists measures: "2 running, 1 failed". */
const COUNTS = new Intl.ListFormat("en", { type: "unit" });

/** Where a part of a run's summary stands: "Ran a subagent" first, "…, ran a subagent" later. */
type Place = "first" | "later";

/** Every string of this area, by key. */
export const messages = {
	// The `agent` tool's call on a run's line: its verb, then the subagent's type and what it is for.
	running: "Running",
	ran: "Ran",
	runningNothing: "Starting a subagent",
	ranNothing: "Ran a subagent",
	typed: (type: string, description: string) => `${type}: ${description}`,
	// The `send_message` tool's call, naming the subagent as its own call did, else by its id.
	messaging: "Messaging",
	messaged: "Messaged",
	messagingNothing: "Messaging a subagent",
	messagedNothing: "Messaged a subagent",
	ranAgents: (count: number, place: Place) =>
		`${place === "first" ? "Ran" : "ran"} ${count === 1 ? "a subagent" : `${NUMBER.format(count)} subagents`}`,
	messagedAgents: (count: number, place: Place) =>
		`${place === "first" ? "Messaged" : "messaged"} ${count === 1 ? "a subagent" : `subagents ${NUMBER.format(count)} times`}`,
	// A call's step in the Steps pane.
	prompt: "Prompt",
	message: "Message",
	report: "Report",
	partial: "Written before it failed",
	toolCalls: (count: number) => (count === 1 ? "1 tool call" : `${NUMBER.format(count)} tool calls`),
	cost: (dollars: number) => (dollars < 0.005 ? "under $0.01" : `$${dollars.toFixed(2)}`),
	open: "Open conversation",
	/** How long a run has gone on or took: seconds, then minutes and seconds, then hours and minutes. */
	elapsed: (seconds: number) =>
		seconds < 60
			? `${seconds}s`
			: seconds < 3600
				? `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`
				: `${Math.floor(seconds / 3600)}h ${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}m`,
	// The summary above the composer and its list.
	subagents: "Subagents",
	runningCount: (count: number) => `${NUMBER.format(count)} running`,
	failedCount: (count: number) => `${NUMBER.format(count)} failed`,
	allCount: (count: number) => NUMBER.format(count),
	/** The summary's name for a screen reader: its title and its counts. */
	summaryLabel: (counts: readonly string[]) => `Subagents: ${COUNTS.format(counts)}`,
	filter: "Filter by name",
	nothingFound: "Nothing found",
	groupFailed: "Failed",
	groupRunning: "Running",
	groupDone: "Done",
	stop: "Stop",
	stopOne: (description: string) => `Stop ${description}`,
	couldntStop: (why: string) => `Couldn't stop the subagent. ${why}`,
	// The pane.
	subagent: "Subagent",
	conversationOf: (description: string) => `Conversation of ${description}`,
	unavailable: "This subagent's conversation isn't available.",
	failedUnsaid: "Failed",
};
