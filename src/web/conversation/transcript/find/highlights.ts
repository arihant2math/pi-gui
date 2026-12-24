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

/** Where each unit of `text` in lower case stands in `text`: "İ" becomes two units, which shifts all that follow it. */
function originalOffsets(text: string): number[] {
	const offsets: number[] = [];
	// A letter with its accents at a time: in some languages they are lower-cased together.
	for (const { 0: letter, index } of text.matchAll(/.\p{M}*/gsu)) {
		const units = letter.toLocaleLowerCase().length;
		for (let unit = 0; unit < units; unit++) offsets.push(index + Math.min(unit, letter.length - 1));
	}
	return offsets;
}

/** The start and end of every place `query` stands in `text`, letter case ignored. */
export function placesIn(text: string, query: string): [start: number, end: number][] {
	const wanted = query.toLocaleLowerCase();
	const places: [number, number][] = [];
	if (wanted.trim() === "") return places;
	const lower = text.toLocaleLowerCase();
	const offsets = lower.length === text.length ? undefined : originalOffsets(text);
	for (let at = lower.indexOf(wanted); at !== -1; at = lower.indexOf(wanted, at + wanted.length)) {
		const last = at + wanted.length - 1;
		places.push(offsets === undefined ? [at, last + 1] : [offsets[at]!, offsets[last]! + 1]);
	}
	return places;
}

/** Every place `query` stands in the text drawn under `within`, letter case ignored. */
export function textPlaces(within: Element, query: string): Range[] {
	const ranges: Range[] = [];
	if (query.trim() !== "") {
		const texts = document.createTreeWalker(within, NodeFilter.SHOW_TEXT);
		for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
			for (const [start, end] of placesIn(node.nodeValue!, query)) {
				const range = new Range();
				range.setStart(node, start);
				range.setEnd(node, end);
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
