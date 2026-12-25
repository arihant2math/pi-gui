// The composer's texts. From Pi Roam's plugins/transcript/messages.ts and plugins/providers/messages.ts where the
// words are the same.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { failure, reason } from "../../notices/notices.ts";

const NUMBER = new Intl.NumberFormat();
// The figures' numbers: tokens short (980, 9.3K, 128K, 1.1M), dollars ($0.031, $12.40, $100, $1.2K), a share (99%).
const TOKENS = new Intl.NumberFormat(undefined, {
	notation: "compact",
	maximumFractionDigits: 1,
	maximumSignificantDigits: 3,
	roundingPriority: "lessPrecision",
});
const DOLLARS = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const KILODOLLARS = new Intl.NumberFormat(undefined, {
	style: "currency",
	currency: "USD",
	notation: "compact",
	maximumFractionDigits: 1,
});
const CENTS = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const FRACTION = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumSignificantDigits: 2 });
const PERCENT = new Intl.NumberFormat(undefined, { style: "percent" });

/** `why` ending as a sentence does: a reason given as words gets its full stop, one given as a sentence keeps its own. */
function sentence(why: string): string {
	return /[.!?]$/.test(why) ? why : `${why}.`;
}

/** An amount as exact as it is worth reading: "$12.40", "$0.031", "$0.00". */
function exactDollars(amount: number): string {
	return (amount === 0 || amount >= 1 ? CENTS : FRACTION).format(amount);
}

const LEVELS: Record<ThinkingLevel, string> = {
	off: "Off",
	minimal: "Minimal",
	low: "Low",
	medium: "Medium",
	high: "High",
	xhigh: "Extra high",
	max: "Max",
};

/** The levels a narrow composer shortens; the others are short already. */
const SHORT_LEVELS: Partial<Record<ThinkingLevel, string>> = { minimal: "Min", medium: "Med" };

/** The composer's texts, by key. */
export const messages = {
	message: "Message",
	placeholder: "Message Pi…",
	attach: "Attach pictures",
	send: "Send",
	stop: "Stop",
	steer: "Steer",
	queue: "Queue",
	close: "Close",

	/** The composer's keys as the keys editor lists them (`composer-keys.ts`). */
	sendCommand: "Send message",
	newLineCommand: "New line",
	queueCommand: "Queue message",
	stopCommand: "Stop",
	dequeueCommand: "Edit queued messages",

	noModelChosen: "No model is chosen",
	chooseModel: "Choose model",
	notSent: (why: string) => `Couldn't send the message. ${sentence(why)}`,
	notStopped: (why: string) => `Couldn't stop. ${sentence(why)}`,
	queueNotTaken: (why: string) => `Couldn't take the queued messages back. ${sentence(why)}`,
	commandFailed: (name: string, why: string) => `/${name} didn't work: ${sentence(reason(why))}`,
	commandNeedsSession: (name: string) => `/${name} runs only in a session. Start one with a message first.`,
	bashRunning: "A command is already running.",
	bashFailed: (why: string) => `Couldn't run the command. ${sentence(why)}`,
	bashUnsure: (why: string) => `${sentence(why)} The command may not have run.`,
	modelRefused: (name: string, why: string) => `${name} wasn't chosen. ${sentence(why)}`,
	levelRefused: (level: ThinkingLevel, why: string) =>
		`Thinking level ${LEVELS[level].toLowerCase()} wasn't set. ${sentence(why)}`,

	cantReadPictures: (model: string) => `${model} can't read pictures.`,
	onlyPictures: "Only pictures can be attached.",
	pictureUnsendable: (name: string) => `${name} can't be sent in this format. Attach it as a PNG or JPEG.`,
	pictureUnread: (name: string) => `Couldn't read ${name}.`,
	pictures: "Attached pictures",
	removePicture: (name: string) => `Remove ${name}`,
	pastedLines: (lines: number) => `Pasted text · ${NUMBER.format(lines)} lines`,
	pastedCharacters: (characters: number) => `Pasted text · ${NUMBER.format(characters)} characters`,
	pastedText: "pasted text",
	pasteTooLong: "That's too long to paste. Save it as a file and mention the file with @.",
	chipSelected: (name: string, key: string) => `${name}, selected. Press ${key} to remove it`,
	chipRemoved: (name: string) => `Removed ${name}`,

	suggestions: "Suggestions",
	commandsTitle: "Commands",
	nothingFound: "Nothing found",
	searching: "Searching…",
	// A folder's arrow in the suggestions: a press, or Tab, goes into it instead of naming it.
	goInto: "Go into this folder",
	commandHint: (argumentHint: string | undefined, description: string | undefined) =>
		[argumentHint, description].filter((part) => part !== undefined && part !== "").join(" · "),

	model: "Model",
	modelSkeleton: "Model name",
	searchModels: "Search models",
	noModelsFound: "No models found.",
	noModels: "No models yet. Sign in to a provider in Settings.",
	modelsNotLoaded: "Couldn't load the models.",
	modelsTitle: "Models",
	/** Under a virtual model: the model that answered last, after the chosen one's name ("auto → gpt-5.6-luna"). */
	routedTo: (name: string) => `→ ${name}`,
	modelName: (name: string, routed: string | undefined) =>
		routed === undefined ? `Model: ${name}` : `Model: ${name}, answered by ${routed}`,
	pickedModel: (name: string, provider: string) => `Model: ${name} (${provider})`,
	/** A listed model's provider, on the model new sessions start on. */
	providerAndDefault: (provider: string) => `${provider} · Default`,
	defaultOffer: (name: string) => `Make ${name} the default`,
	defaultModelSet: (name: string) => `Default model: ${name}`,
	defaultRefused: (name: string, why: string) => failure(`${name} wasn't made the default.`, sentence(why)),
	noProviderSignedIn: "No provider is signed in",
	signIn: "Sign in…",
	thinkingLevel: "Thinking level",
	level: (level: ThinkingLevel) => LEVELS[level],
	shortLevel: (level: ThinkingLevel) => SHORT_LEVELS[level],
	pickedLevel: (level: ThinkingLevel) => `Thinking level: ${LEVELS[level]}`,

	/** The figures below the composer: how full the context is, its size after the tokens used ("9.3K/128K"). */
	contextSize: (size: number) => `/${TOKENS.format(size)}`,
	/** The context's tokens right after a compaction: not known until the next answer. */
	unknownFigure: "?",
	contextFigureName: (used: number, size: number) =>
		`Context: ${NUMBER.format(used)} of ${NUMBER.format(size)} tokens used`,
	contextUnknownName: (size: number) => `Context: not known until the next answer, of ${NUMBER.format(size)} tokens`,
	contextName: "Context",
	contextShare: (share: number) => `${PERCENT.format(share)} used`,
	contextUsed: "Used",
	contextFree: "Free",
	contextOf: (size: number) => `of ${TOKENS.format(size)}`,
	compactsAutomatically: "Compacts automatically",
	contextCompacted: "Compacted",
	times: (count: number) => (count === 1 ? "1 time" : `${NUMBER.format(count)} times`),
	tokenCount: (count: number) => TOKENS.format(count),
	/** The newest request's cache hit rate ("CH 99%"; no request yet: "CH –"). */
	cacheFigure: (rate: number | undefined) => `CH ${rate === undefined ? "–" : PERCENT.format(rate)}`,
	cacheFigureName: (rate: number | undefined) =>
		rate === undefined ? "Cache hit rate: no request yet" : `Cache hit rate: ${PERCENT.format(rate)}`,
	cacheTitle: "Cache hit rate, last request",
	cacheRead: "From the cache",
	cacheWritten: "Written to it",
	cacheMissed: "Not cached",
	share: (share: number) => PERCENT.format(share),
	/** The footer's short cost. Whole dollars once rounding to cents would first show $100.00. */
	costFigure: (amount: number) => {
		if (amount > 0 && amount < 0.01) return `<${CENTS.format(0.01)}`;
		if (amount < 99.995) return CENTS.format(amount);
		return (amount < 1_000 ? DOLLARS : KILODOLLARS).format(amount);
	},
	costFigureName: (amount: number) => `Cost of this session: ${exactDollars(amount)}`,
	costTitle: "Cost, this session",
	costInput: "Input",
	costOutput: "Output",
	costCacheRead: "Cache reads",
	costCacheWrite: "Cache writes",
	costLast: "Last answer",
	money: (amount: number) => exactDollars(amount),
	noFigure: "–",

	statuses: "Status",
};
