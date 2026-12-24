// A thought's words as a running line shows them below it: plain, without Markdown's markers. Only what marks something
// goes. A name (`mcp__server__tool`, `__init__.py`), a power (`2**8`) and a glob (`src/**/*.ts`) keep their characters,
// also where Markdown would read two of them as a pair.

/** A line's own marker: a heading's, a quote's, a list item's. */
const LINE_MARKER = /^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+)/;
/** A code block's fence, with its language. */
const FENCE = /^\s*(`{3,}|~{3,})[^`]*$/;
// What is kept as it is: a code span's inside, and one word between two `__`, which is a name (`__init__`) far more often
// than a bold word: models make text bold with `**`.
const KEPT = /(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)|(?<!\w)__\w+__(?!\w)/g;
/** The same in a line still written, where a code span's end may not have come yet. */
const KEPT_WRITING = /(?<!`)(`+)(?!`)(?:(.+?)(?<!`)\1(?!`)|(.*)$)|(?<!\w)__\w+__(?!\w)/g;
/** Stands for what is kept while the text around it is read. */
const PLACE = "\0";

/** Each marker with the text up to its partner: it opens at the start of a word and closes at the end of one. */
const PAIRS = [
	/(?<![\w/*])\*\*(?![\s/])((?:(?!(?<![\w/*])\*\*(?![\s/])).)+?)(?<!\s)\*\*(?![\w/])/g,
	/(?<!\w)~~(?!\s)((?:(?!(?<!\w)~~(?!\s)).)+?)(?<!\s)~~(?!\w)/g,
	/(?<![\w/])__(?!\s)((?:(?!(?<![\w/])__(?!\s)).)+?)(?<!\s)__(?![\w/])/g,
];
/** A marker still without its partner; a `__` is likelier a name's. */
const OPEN_MARKER = /(?<![\w/*])\*\*(?![\s/])|(?<!\w)~~(?!\s)/g;

/**
 * The words of the thought `thinking`: each line's markers taken out, blank lines gone (below a line this quiet they
 * leave gaps), single line breaks kept. While it is `writing`, a marker in its last line whose partner has not come yet
 * is out already: it would show until the partner came, then go and move the text.
 */
export function thoughtWords(thinking: string, writing: boolean): string {
	const lines = thinking.split("\n");
	let fence: string | undefined;
	return lines
		.map((line, index) => {
			const mark = FENCE.exec(line)?.[1];
			if (fence === undefined ? mark !== undefined : mark?.startsWith(fence)) {
				fence = fence === undefined ? mark : undefined;
				return "";
			}
			if (fence !== undefined) return line.trim();
			return lineWords(line.replace(LINE_MARKER, ""), writing && index === lines.length - 1).trim();
		})
		.filter((line) => line !== "")
		.join("\n");
}

/** A line's text without the markers in it. */
function lineWords(line: string, writing: boolean): string {
	const kept: string[] = [];
	let text = line.replace(
		writing ? KEPT_WRITING : KEPT,
		(whole: string, ticks?: string, code?: string, open?: string) => {
			kept.push(ticks === undefined ? whole : (code ?? open ?? ""));
			return PLACE;
		},
	);
	for (const pair of PAIRS) text = text.replace(pair, "$1");
	if (writing) text = text.replace(OPEN_MARKER, "");
	return text.replaceAll(PLACE, () => kept.shift() ?? "");
}
