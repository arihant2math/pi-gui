// What pi-web-access's tools give as text, read for the page: without the lines meant for the model, a search's
// answers and sources by query, a fetch's pages by address. Pure; the formats are the extension's own
// (`web-tool-core.ts`), read at a trust boundary: a text in another shape stays one text.

/** A page on the web as a result names it. */
export interface WebLink {
	readonly url: string;
	readonly title?: string;
	/** Why it couldn't be fetched. */
	readonly error?: string;
	/** What it says about a claim, quoted. */
	readonly passages?: readonly string[];
}

/** What one query of a search gave: the providers' answer as Markdown, the pages found, or why it failed. */
export interface SearchSection {
	/** The query, where the result names it: a search of several queries does. */
	readonly query: string | undefined;
	readonly answer: string;
	readonly sources: readonly WebLink[];
	readonly error: string | undefined;
}

/** The texts of a list that may be anything: an argument's, a detail's. */
export function texts(value: unknown): readonly string[] {
	return Array.isArray(value) ? value.filter((each): each is string => typeof each === "string" && each !== "") : [];
}

/**
 * What the extension ends a result with, for the model: that the output was cut, which characters it shows, and
 * where the rest is stored with the call that reads it. Each after a rule of its own, on one line.
 */
const GUIDANCE =
	/(?:\n+---\n(?:\[Output truncated\.\]|Showing [^\n]*|[^\n]*\bresponseId\b[^\n]*|Content retrieval is not registered\.|Authenticated fetch cache is off[^\n]*))+\s*$/;

/** `text` without the lines the extension ends it with for the model. */
export function withoutGuidance(text: string): string {
	return text.replace(GUIDANCE, "").trimEnd();
}

/** The site of an address on the web, without its `www.`; none for any other address (a file's path, a script's). */
export function siteOf(url: string): string | undefined {
	if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return undefined;
	return new URL(url).hostname.replace(/^www\./, "");
}

/** A page's title as a link shows it: without a heading's marks; none where a result gave the address for one. */
export function titleOf(link: WebLink): string | undefined {
	const title = link.title?.replace(/^#+\s*/, "").trim();
	return title === undefined || title === "" || title === link.url ? undefined : title;
}

/**
 * The start of `text`, at most `limit` characters, ended where a paragraph ends, else a line; `text` when no longer.
 * A Markdown heading at its end goes too: it heads what was cut.
 */
export function startOf(text: string, limit: number): string {
	if (text.length <= limit) return text;
	const start = text.slice(0, limit);
	const paragraph = start.lastIndexOf("\n\n");
	const end = paragraph > 0 ? paragraph : start.lastIndexOf("\n");
	const kept = end > 0 ? start.slice(0, end) : start;
	const last = kept.lastIndexOf("\n\n");
	return last > 0 && /^#+ /.test(kept.slice(last + 2)) ? kept.slice(0, last) : kept;
}

/** A search's first line: the providers that answered. */
const PROVIDERS = /^\*\*Providers?(?: used)?:\*\* .*\n\n/m;

/** The head of one query's part of a search of several, with the provider a curated search names after it. */
const QUERY = /^## Query: "(.*)"(?: \([^()\n]*\))?$/m;

/** What separates a query's answer from its sources. */
const SOURCES = "\n\n---\n\n**Sources:**\n";

/** A source: its number and title (a PDF's may span lines), then its address on a line of its own. */
const SOURCE = /^\d+\. ([\s\S]*?)\n {3}(\S+)$/gm;

function section(query: string | undefined, text: string): SearchSection {
	const body = text.trim();
	if (body.startsWith("Error: ")) return { query, answer: "", sources: [], error: body.slice("Error: ".length) };
	const at = body.lastIndexOf(SOURCES);
	const list = at < 0 ? body : body.slice(at + SOURCES.length);
	const sources = [...list.matchAll(SOURCE)].map((found) => ({
		title: found[1]!.replace(/\s+/g, " "),
		url: found[2]!,
	}));
	// Without the separator the text is its sources alone, nothing found, or a text in a shape of its own.
	const answer = at >= 0 ? body.slice(0, at) : sources.length > 0 || body === "No results found." ? "" : body;
	return { query, answer, sources, error: undefined };
}

/** A search's result by query, in the order asked; one part without a query for a search that names none. */
export function searchSections(text: string): readonly SearchSection[] {
	const parts = withoutGuidance(text).replace(PROVIDERS, "").split(QUERY);
	if (parts.length === 1) return [section(undefined, parts[0]!)];
	const sections: SearchSection[] = [];
	for (let at = 1; at < parts.length; at += 2) sections.push(section(parts[at], parts[at + 1] ?? ""));
	return sections;
}

/** The head of a fetch of several pages that lists them. */
const FETCHED = "## Fetched URLs\n\n";

/** A fetched page's line: its title, then how much was read. */
const READ = /^(.*) \(\d+ chars\)$/;

/**
 * The pages a fetch of several addresses lists, each with its title or why it failed, in the order of `urls`; none
 * for a result in another shape (one page's content, answers about the pages).
 */
export function fetchedPages(text: string, urls: readonly string[]): readonly WebLink[] | undefined {
	const body = withoutGuidance(text);
	if (!body.startsWith(FETCHED)) return undefined;
	const lines = body.slice(FETCHED.length).split(/^- /m).slice(1);
	if (lines.length !== urls.length) return undefined;
	return lines.map((line, index) => {
		const url = urls[index]!;
		const failed = `${url}: Error - `;
		if (line.startsWith(failed)) return { url, error: line.slice(failed.length).trim() };
		return { url, title: READ.exec(line.trim())?.[1] };
	});
}

/** Why a fetch failed, as the extension words it: after `Error: ` on a line, or after a page's `Error - `. */
export function fetchFailure(text: string): string | undefined {
	return /(?:^Error: |: Error - )(.+)$/m.exec(text)?.[1];
}
