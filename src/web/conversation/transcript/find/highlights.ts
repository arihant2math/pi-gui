// Marks what Find looks for in the text the page draws, with the browser's own highlights
// (`::highlight(conversation-find)`, find-bar.module.css): ranges over the text, so nothing in the rows changes. Every
// conversation with its Find open marks into the one highlight.

/** The highlight's name in CSS. */
const NAME = "conversation-find";

const marked = new Map<object, readonly Range[]>();

function publish(): void {
	// Without the browser's highlights (before Safari 17.2, Firefox 140) the found row's outline alone marks it.
	if (typeof Highlight === "undefined") return;
	const ranges = [...marked.values()].flat();
	if (ranges.length === 0) CSS.highlights.delete(NAME);
	else CSS.highlights.set(NAME, new Highlight(...ranges));
}

/** Every place `query` stands in the text drawn under `within`, letter case ignored. */
export function textPlaces(within: Element, query: string): Range[] {
	const wanted = query.toLocaleLowerCase();
	const ranges: Range[] = [];
	if (wanted.trim() !== "") {
		const texts = document.createTreeWalker(within, NodeFilter.SHOW_TEXT);
		for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
			const text = node.nodeValue!.toLocaleLowerCase();
			for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + wanted.length)) {
				const range = new Range();
				range.setStart(node, at);
				range.setEnd(node, at + wanted.length);
				ranges.push(range);
			}
		}
	}
	return ranges;
}

/** Marks `places` as `owner`'s, in place of what it marked before. */
export function markText(owner: object, places: readonly Range[]): void {
	marked.set(owner, places);
	publish();
}

/** Takes `owner`'s marks away. */
export function unmarkText(owner: object): void {
	if (marked.delete(owner)) publish();
}
