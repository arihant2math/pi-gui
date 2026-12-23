// web_search's card: "Searched the web for" its first query, described by how many queries it ran and how many
// results they gave. Its step lists the queries, each over what the search providers answered (as Markdown) and the
// pages found (as links); a result that names no query follows the list of queries whole.

import type { Call } from "../conversation/model/rows.ts";
import { firstLine, isGoing, resultDetail, resultText, stringArg } from "../conversation/tools/call-text.ts";
import { defineToolCard, type Label, type ToolCardCall } from "../conversation/tools/card.ts";
import { ErrorBlock, FailureLine, Note, Part } from "../conversation/tools/detail-parts.tsx";
import { AskedList, LinkList, WebText } from "./detail-parts.tsx";
import { messages } from "./messages.ts";
import { type SearchSection, searchSections, texts } from "./result-text.ts";
import styles from "./search-card.module.css";

/** The queries a search ran: its result's, else its arguments' (`queries`, or the single `query`). */
function queriesOf(call: Call): readonly string[] {
	const ran = texts(resultDetail(call, "queries"));
	if (ran.length > 0) return ran;
	const query = stringArg(call, "query");
	return query === undefined || query === "" ? texts(call.args.queries) : [...texts(call.args.queries), query];
}

function label(call: Call, verb: string, unnamed: string): Label {
	const [query] = queriesOf(call);
	return query === undefined ? { kind: "web", verb: unnamed } : { kind: "web", verb, object: query };
}

/** What a search that is over gave, by query; nothing while it runs (its text is its progress) or once stopped. */
function sectionsOf(call: Call): readonly SearchSection[] {
	return isGoing(call) || call.status === "stopped" ? [] : searchSections(resultText(call));
}

/** A step's second line: why the search failed, else its queries when several and its results once it has them. */
function facts(call: Call): string | undefined {
	if (call.status === "failed") {
		const sections = sectionsOf(call);
		return firstLine(sections.find((each) => each.error !== undefined)?.error ?? sections[0]?.answer ?? "");
	}
	const queries = queriesOf(call).length;
	const results = resultDetail(call, "totalResults");
	if (typeof results !== "number") return queries > 1 ? messages.queries(queries) : undefined;
	return queries > 1 ? messages.queriesAndResults(queries, results) : messages.results(results);
}

defineToolCard("web_search", {
	describe: (call) => label(call, messages.searchedFor, messages.searchedNothing),
	running: (call) => label(call, messages.searchingFor, messages.searchingNothing),
	description: (call) => facts(call) ?? "",
	summary: messages.searchedWeb,
	detail: SearchDetail,
});

/** web_search's step: its queries, and under each what it gave. */
function SearchDetail({ call }: ToolCardCall) {
	const queries = queriesOf(call);
	const sections = sectionsOf(call);
	// A search of several queries heads each one's part with it: the queries are listed only where a part is missing
	// (a result that names none, or one cut short).
	const named = sections.filter((each) => each.query !== undefined).length;
	return (
		<>
			{queries.length === 0 || named >= queries.length ? null : (
				<Part label={messages.query(queries.length)}>
					<AskedList asked={queries.map((text) => ({ text }))} />
				</Part>
			)}
			{call.status === "failed" && named === 0 ? (
				<ErrorBlock call={call} />
			) : (
				sections.map((each, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a result's parts never change places
					<QueryResult key={index} section={each} />
				))
			)}
			{resultDetail(call, "truncated") === true ? <Note>{messages.restCut}</Note> : null}
		</>
	);
}

/** One query's part: the query, then why it failed, or the answer and the pages found. */
function QueryResult({ section }: { readonly section: SearchSection }) {
	const { query, answer, sources, error } = section;
	return (
		<section className={styles.query}>
			{query === undefined ? null : <span className={styles.asked}>{query}</span>}
			{error === undefined ? null : <FailureLine>{error}</FailureLine>}
			{answer === "" ? null : <WebText text={answer} />}
			{sources.length > 0 ? (
				<Part label={messages.found}>
					<LinkList links={sources} />
				</Part>
			) : error === undefined && answer === "" ? (
				<Note>{messages.noResults}</Note>
			) : null}
		</section>
	);
}
