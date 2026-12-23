// The words of pi-web-access's tools on a run's line and in the Steps pane: turning web access on, a web search, a
// claim checked against sources, a fetched page, stored results read again.

const NUMBER = new Intl.NumberFormat();

/** Where a part of a run's summary stands: "Searched the web" first, "…, searched the web" later. */
type Place = "first" | "later";

/** A summary's part: `words` in its place's case, then how often when more than once. */
function times(words: string): (count: number, place: Place) => string {
	const later = words[0]!.toLowerCase() + words.slice(1);
	return (count, place) =>
		`${place === "first" ? words : later}${count === 1 ? "" : ` ${NUMBER.format(count)} times`}`;
}

function counted(count: number, one: string, many: string): string {
	return count === 1 ? one : `${NUMBER.format(count)} ${many}`;
}

/** Every string of this area, by key. */
export const messages = {
	// A call's line while it runs and after, before the query it searches for or the site it fetches from.
	enabling: "Turning on web access",
	enabled: "Turned on web access",
	searchingFor: "Searching the web for",
	searchedFor: "Searched the web for",
	checking: "Checking a claim against sources",
	checked: "Checked a claim against sources",
	fetching: "Fetching",
	fetched: "Fetched",
	readingStored: "Reading stored results",
	readStored: "Read stored results",
	findingIn: "Searching stored results for",
	foundIn: "Searched stored results for",
	// A call whose arguments are still being written.
	searchingNothing: "Searching the web",
	searchedNothing: "Searched the web",
	fetchingNothing: "Fetching a page",
	fetchedNothing: "Fetched a page",
	/** After the first of several: the site a fetch names, the text a search of stored results looks for. */
	pages: (count: number) => counted(count, "1 page", "pages"),
	texts: (count: number) => counted(count, "1 text", "texts"),
	// A run's summary, one part per tool.
	enabledWeb: times("Turned on web access"),
	searchedWeb: times("Searched the web"),
	fetchedWeb: times("Fetched from the web"),
	readStoredResults: times("Read stored results"),
	checkedClaims: (count: number, place: Place) =>
		`${place === "first" ? "Checked" : "checked"} ${counted(count, "a claim", "claims")}`,
	// A step's second line.
	queries: (count: number) => counted(count, "1 query", "queries"),
	results: (count: number) => counted(count, "1 result", "results"),
	queriesAndResults: (queries: number, results: number) =>
		`${counted(queries, "1 query", "queries")} · ${counted(results, "1 result", "results")}`,
	fetchedOf: (fetched: number, pages: number) => `${NUMBER.format(fetched)} of ${NUMBER.format(pages)} fetched`,
	// An open step's parts, by their labels.
	query: (count: number) => (count === 1 ? "Query" : "Queries"),
	found: "Results",
	page: (count: number) => (count === 1 ? "Page" : "Pages"),
	prompt: "Prompt",
	content: "Content",
	answer: "Answer",
	claim: "Claim",
	finding: "Finding",
	sources: "Sources",
	lookedFor: "Looked for",
	matches: "Matches",
	/** How often a text was found in stored results, after it. */
	matchCount: (count: number) => (count === 0 ? "no matches" : counted(count, "1 match", "matches")),
	/** What a check of a claim came to, then the tool's reason. */
	supported: (why: string) => `Supported. ${why}`,
	contradicted: (why: string) => `Contradicted. ${why}`,
	unclear: (why: string) => `Unclear. ${why}`,
	noEvidence: (why: string) => `No evidence found. ${why}`,
	// A shortened text's and a shortened list's toggle.
	showAll: "Show all",
	showLess: "Show less",
	showAllOf: (count: number) => `Show all ${NUMBER.format(count)}`,
	showFirst: (count: number) => `Show the first ${NUMBER.format(count)}`,
	// Quiet lines under a step's parts.
	tools: (names: readonly string[]) => `Tools turned on: ${names.join(", ")}`,
	noResults: "No results.",
	noSources: "No sources found.",
	restCut: "The rest was cut off.",
	linesOf: (shown: number, total: number) => `The first ${NUMBER.format(shown)} of ${NUMBER.format(total)} lines.`,
	charactersOf: (from: number, to: number, total: number) =>
		`Characters ${NUMBER.format(from)}–${NUMBER.format(to)} of ${NUMBER.format(total)}.`,
};
