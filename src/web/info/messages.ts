// The words of the Session info pane.

import type { CacheWarmingStatus } from "@earendil-works/pi-coding-agent";

const NUMBER = new Intl.NumberFormat();
const PERCENT = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const CENTS = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const FRACTION = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumSignificantDigits: 2 });
const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const TIME = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

/** An amount as exact as it is worth reading: "$12.40", "$0.031", "$0.00". */
function money(amount: number): string {
	return (amount === 0 || amount >= 1 ? CENTS : FRACTION).format(amount);
}

/** Every string of this area, by key. */
export const messages = {
	title: "Session info",
	loading: "Loading…",

	session: "Session",
	name: "Name",
	noName: "Not named",
	id: "ID",
	file: "File",
	notSaved: "Not saved until the first message",
	copyPath: "Copy path",
	copied: "Copied",
	couldntCopy: "Couldn't copy",
	folder: "Folder",
	branch: "Git branch",
	created: "Created",
	when: (at: number) => WHEN.format(at),
	forkedFrom: "Forked from",
	untitled: "New session",

	conversation: "Conversation",
	messages: "Messages",
	fromYou: "From you",
	fromPi: "From Pi",
	toolCalls: "Tool calls",
	toolResults: "Tool results",
	compactions: "Compactions",
	count: (count: number) => NUMBER.format(count),

	tokens: "Tokens",
	input: "Input",
	output: "Output",
	cacheRead: "Read from the cache",
	cacheWrite: "Written to the cache",
	total: "Total",

	cost: "Cost",
	money,
	modelCost: (cost: number, tokens: number) => `${money(cost)} · ${NUMBER.format(tokens)} tokens`,
	toolsAndSummaries: "Tools and summaries",

	context: "Context",
	used: "Used",
	contextUsed: (tokens: number, share: number) => `${NUMBER.format(tokens)} (${PERCENT.format(share)})`,
	contextUnknown: "Not known until the next answer",
	window: "Window",

	cacheWarming: "Cache warming",
	mode: "Mode",
	status: "Status",
	/** What pi's cache warmer does now, in pi's own reasons where it gives one. */
	warming: (status: CacheWarmingStatus | undefined): string => {
		if (status === undefined) return "Not available";
		if (status.state === "refreshing") return "Refreshing now";
		if (status.state === "scheduled")
			return status.nextWarmAt === undefined ? "Scheduled" : `Next refresh at ${TIME.format(status.nextWarmAt)}`;
		return status.reason === undefined ? "Not active" : `Not active: ${status.reason}`;
	},
	missCost: "A cache miss would cost",
	warmCost: "A refresh costs",

	tools: "Tools",
	toolsOn: (on: number, all: number) => `${NUMBER.format(on)} of ${NUMBER.format(all)} on`,
	noTools: "No tools",

	extensions: "Extensions",

	startup: "When the session started",
	details: "Details",
};
