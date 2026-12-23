// The rules of reading pi-web-access's results, over texts in the extension's shapes.

import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchedPages, searchSections, siteOf, startOf, withoutGuidance } from "./result-text.ts";

const STORED =
	'\n---\nFull search results are stored as responseId "abc". Use get_search_content({ responseId: "abc", queryIndex: 0 }) to retrieve the first bounded page.';

test("the lines for the model are left out, a rule of the page's own is kept", () => {
	assert.equal(withoutGuidance(`Answer\n\n---\n[Output truncated.]${STORED}`), "Answer");
	assert.equal(withoutGuidance("Page\n\n---\nShowing chars 0-10 of 90."), "Page");
	assert.equal(withoutGuidance("Above\n\n---\n\nBelow"), "Above\n\n---\n\nBelow");
});

test("a search of several queries is read by query: its answer, its sources, or its error", () => {
	const text = `**Providers used:** Query 1: exa; Query 2: exa

## Query: "a "quoted" query"

## Exa

An answer.

---

**Sources:**
1. A title
   https://a.example/page

2. A title
over two lines
   https://b.example/

## Query: "second"

Error: Search failed:
  - Exa: fetch failed
${STORED}`;
	assert.deepEqual(searchSections(text), [
		{
			query: 'a "quoted" query',
			answer: "## Exa\n\nAn answer.",
			sources: [
				{ title: "A title", url: "https://a.example/page" },
				{ title: "A title over two lines", url: "https://b.example/" },
			],
			error: undefined,
		},
		{ query: "second", answer: "", sources: [], error: "Search failed:\n  - Exa: fetch failed" },
	]);
});

test("a search of one query names none, and a text in another shape stays one text", () => {
	const found = searchSections("**Provider:** exa\n\n1. A title\n   https://a.example/\n");
	assert.deepEqual(found, [
		{ query: undefined, answer: "", sources: [{ title: "A title", url: "https://a.example/" }], error: undefined },
	]);
	assert.deepEqual(searchSections("No results found."), [
		{ query: undefined, answer: "", sources: [], error: undefined },
	]);
	assert.equal(
		searchSections("## Key findings\n\n1. First.\n2. Second.")[0]?.answer,
		"## Key findings\n\n1. First.\n2. Second.",
	);
});

test("a fetch of several pages lists each with its title or its failure", () => {
	const urls = ["https://a.example/", "https://b.example/"];
	const text = `## Fetched URLs\n\n- A page (647 chars)\n- https://b.example/: Error - HTTP 403: Forbidden\n\nFallback options:\n  • Set a key\n\n---\nUse get_search_content({ responseId: "abc", urlIndex: 0 }) to retrieve bounded content slices.`;
	assert.deepEqual(fetchedPages(text, urls), [
		{ url: urls[0], title: "A page" },
		{ url: urls[1], error: "HTTP 403: Forbidden\n\nFallback options:\n  • Set a key" },
	]);
	assert.equal(fetchedPages("## Page answers\n\n### A page\nAn answer.", urls), undefined);
	assert.equal(fetchedPages(text, [urls[0]!]), undefined);
});

test("a text's start ends with a paragraph, never with a heading; only a web address has a site", () => {
	assert.equal(startOf("One.\n\n## Two\n\nThree, which is long.", 20), "One.");
	assert.equal(startOf("Short.", 20), "Short.");
	assert.equal(siteOf("https://www.example.com/a?b"), "example.com");
	assert.equal(siteOf("javascript:alert(1)"), undefined);
	assert.equal(siteOf("/Users/sam/video.mp4"), undefined);
});
