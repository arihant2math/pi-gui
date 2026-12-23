// get_search_content's card: "Read stored results" (what a search or a fetch kept, read again by its id), or
// "Searched stored results for" the first text it looks for; described by the page or the query read. Its step links
// the page, lists the texts looked for with how often each was found, then shows the matches as text or the content
// as Markdown, and which characters of it.

import type { Call } from "../conversation/model/rows.ts";
import { resultDetail, resultText, stringArg } from "../conversation/tools/call-text.ts";
import { defineToolCard, type Label, type ToolCardCall } from "../conversation/tools/card.ts";
import { CodeBlock } from "../conversation/tools/code-block.tsx";
import { ErrorBlock, Note, Part } from "../conversation/tools/detail-parts.tsx";
import { type Asked, AskedList, LinkList, WebText } from "./detail-parts.tsx";
import { messages } from "./messages.ts";
import { texts, withoutGuidance } from "./result-text.ts";

/** The texts a call looks for in what is stored: `findText`, one text or several. */
function findsOf(call: Call): readonly string[] {
	const one = stringArg(call, "findText");
	return one === undefined || one === "" ? texts(call.args.findText) : [one];
}

function label(call: Call, read: string, find: string): Label {
	const finds = findsOf(call);
	const [first] = finds;
	if (first === undefined) return { kind: "read", verb: read };
	const extra = finds.length > 1 ? messages.texts(finds.length) : undefined;
	return { kind: "search", verb: find, object: first, extra };
}

/** A text detail of the result, if it is text. */
function detail(call: Call, name: string): string | undefined {
	const value = resultDetail(call, name);
	return typeof value === "string" ? value : undefined;
}

defineToolCard("get_search_content", {
	describe: (call) => label(call, messages.readStored, messages.foundIn),
	running: (call) => label(call, messages.readingStored, messages.findingIn),
	// A failed call's second line is why it failed.
	description: (call) =>
		call.status === "failed" ? undefined : (detail(call, "title") ?? detail(call, "query") ?? ""),
	summary: messages.readStoredResults,
	detail: StoredDetail,
});

/** The texts looked for, each with how often the result found it. */
function askedOf(call: Call): readonly Asked[] {
	const found = resultDetail(call, "queryResults");
	const counts = new Map<string, number>();
	for (const each of Array.isArray(found) ? found : []) {
		if (typeof each?.query === "string" && typeof each.matchCount === "number")
			counts.set(each.query, each.matchCount);
	}
	return findsOf(call).map((text) => {
		const count = counts.get(text);
		return { text, note: count === undefined ? undefined : messages.matchCount(count) };
	});
}

/** get_search_content's step: the page or query read, the texts looked for, then the matches or the content. */
function StoredDetail({ call }: ToolCardCall) {
	if (call.status === "failed") return <ErrorBlock call={call} />;
	const url = detail(call, "url");
	const title = detail(call, "title");
	const query = detail(call, "query");
	const asked = askedOf(call);
	const whole = withoutGuidance(resultText(call));
	// The content starts with the page's title or the query, which the part above says.
	const head = query === undefined ? `# ${title ?? url}\n\n` : `## Results for: "${query}"\n\n`;
	const text = whole.startsWith(head) ? whole.slice(head.length) : whole;
	const offset = resultDetail(call, "offset");
	const returned = resultDetail(call, "returnedChars");
	const length = resultDetail(call, "contentLength");
	const part = typeof offset === "number" && typeof returned === "number" && typeof length === "number";
	return (
		<>
			{url !== undefined ? (
				<Part label={messages.page(1)}>
					<LinkList links={[{ url, title }]} />
				</Part>
			) : query !== undefined ? (
				<Part label={messages.query(1)}>
					<AskedList asked={[{ text: query }]} />
				</Part>
			) : null}
			{asked.length === 0 ? null : (
				<Part label={messages.lookedFor}>
					<AskedList asked={asked} />
				</Part>
			)}
			{text === "" ? null : asked.length > 0 ? (
				<CodeBlock label={messages.matches} code={text} keep="start" />
			) : (
				<Part label={messages.content}>
					<WebText text={text} />
				</Part>
			)}
			{part && returned < length ? (
				<Note>{messages.charactersOf(offset + 1, offset + returned, length)}</Note>
			) : null}
		</>
	);
}
