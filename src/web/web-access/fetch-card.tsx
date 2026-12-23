// fetch_content's card: "Fetched" the site of its first address, described by the page's title, by how many of
// several pages it got, or by why it failed. Its step links the pages, each with its title or its failure, then
// shows what one page gave: its content or the answer to the call's prompt as Markdown, a page fetched raw as code,
// its pictures.

import type { Call } from "../conversation/model/rows.ts";
import { firstLine, isGoing, resultDetail, resultText, stringArg } from "../conversation/tools/call-text.ts";
import { defineToolCard, type Label, type ToolCardCall } from "../conversation/tools/card.ts";
import { CodeBlock } from "../conversation/tools/code-block.tsx";
import { CallPictures, ErrorBlock, Note, Part } from "../conversation/tools/detail-parts.tsx";
import { codeLanguage } from "../kit/code/code-language.ts";
import { LinkList, WebText } from "./detail-parts.tsx";
import { messages } from "./messages.ts";
import { fetchedPages, fetchFailure, siteOf, texts, type WebLink, withoutGuidance } from "./result-text.ts";

/** The addresses a fetch names: its result's, else its arguments' (the single `url`, then `urls`). */
function urlsOf(call: Call): readonly string[] {
	const fetched = texts(resultDetail(call, "urls"));
	if (fetched.length > 0) return fetched;
	const url = stringArg(call, "url");
	return url === undefined || url === "" ? texts(call.args.urls) : [url, ...texts(call.args.urls)];
}

function label(call: Call, verb: string, unnamed: string): Label {
	const urls = urlsOf(call);
	const [first] = urls;
	if (first === undefined) return { kind: "web", verb: unnamed };
	const extra = urls.length > 1 ? messages.pages(urls.length) : undefined;
	return { kind: "web", verb, object: siteOf(first) ?? first, extra };
}

/** What a fetch that is over gave, without the lines for the model; nothing while it runs (its text is progress). */
function textOf(call: Call): string {
	return isGoing(call) ? "" : withoutGuidance(resultText(call));
}

/** Why a failed fetch failed: the extension's error line, else its text's first line. */
function failure(call: Call): string | undefined {
	if (call.status !== "failed") return undefined;
	const text = textOf(call);
	return fetchFailure(text) ?? firstLine(text);
}

/** A step's second line: why the fetch failed, one page's title, or how many of several pages it got. */
function facts(call: Call): string | undefined {
	const count = urlsOf(call).length;
	const fetched = resultDetail(call, "successful");
	const title = resultDetail(call, "title");
	if (call.status === "failed") return failure(call);
	if (count === 1) return typeof title === "string" ? title : undefined;
	return typeof fetched === "number" && fetched < count ? messages.fetchedOf(fetched, count) : undefined;
}

defineToolCard("fetch_content", {
	describe: (call) => label(call, messages.fetched, messages.fetchedNothing),
	running: (call) => label(call, messages.fetching, messages.fetchingNothing),
	description: (call) => facts(call) ?? "",
	summary: messages.fetchedWeb,
	detail: FetchDetail,
});

/** fetch_content's step: its pages, its prompt, then what a page gave or why the fetch failed. */
function FetchDetail({ call, place }: ToolCardCall) {
	const urls = urlsOf(call);
	const text = textOf(call);
	const listed = fetchedPages(text, urls);
	const title = resultDetail(call, "title");
	const pages: readonly WebLink[] =
		listed ?? urls.map((url) => ({ url, title: urls.length === 1 && typeof title === "string" ? title : undefined }));
	const prompt = stringArg(call, "prompt");
	const mode = resultDetail(call, "mode") ?? call.args.mode;
	const shown = resultDetail(call, "shownLines");
	const total = resultDetail(call, "totalLines");
	return (
		<>
			{pages.length === 0 ? null : (
				<Part label={messages.page(pages.length)}>
					<LinkList links={pages} />
				</Part>
			)}
			{prompt === undefined ? null : <CodeBlock label={messages.prompt} code={prompt} keep="start" />}
			{/* A list of pages says which failed and why; any other failure is its error. */}
			{listed !== undefined || text === "" ? null : call.status === "failed" ? (
				<ErrorBlock call={call} />
			) : mode === "raw" ? (
				<CodeBlock label={messages.content} code={text} language={languageOf(urls[0])} keep="start" />
			) : (
				<Part label={mode === "answer" ? messages.answer : messages.content}>
					<WebText text={text} />
				</Part>
			)}
			<CallPictures call={call} session={place.session} />
			{resultDetail(call, "truncated") !== true ? null : typeof shown === "number" && typeof total === "number" ? (
				<Note>{messages.linesOf(shown, total)}</Note>
			) : (
				<Note>{messages.restCut}</Note>
			)}
		</>
	);
}

/** The language of a page fetched raw, by its address's file name. */
function languageOf(url: string | undefined): string | undefined {
	return url !== undefined && URL.canParse(url) ? codeLanguage(new URL(url).pathname) : undefined;
}
