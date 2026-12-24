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

/**
 * The start and end of every place `query` stands in `text`, letter case ignored. `holds` may refuse a place; the
 * next is then looked for from its second letter on.
 */
export function placesIn(
	text: string,
	query: string,
	holds: (start: number, end: number) => boolean = () => true,
): [start: number, end: number][] {
	const wanted = query.toLocaleLowerCase();
	const places: [number, number][] = [];
	if (wanted.trim() === "") return places;
	const lower = text.toLocaleLowerCase();
	const offsets = lower.length === text.length ? undefined : originalOffsets(text);
	for (let at = lower.indexOf(wanted); at !== -1; ) {
		const last = at + wanted.length - 1;
		const place: [number, number] = offsets === undefined ? [at, last + 1] : [offsets[at]!, offsets[last]! + 1];
		const held = holds(...place);
		if (held) places.push(place);
		at = lower.indexOf(wanted, held ? last + 1 : at + 1);
	}
	return places;
}

/** The block `element`'s text flows in: bold, code and links stand inside its lines. */
function blockOf(element: Element): Element {
	let block = element;
	while (block.parentElement !== null && /^(inline|contents)$/.test(getComputedStyle(block).display))
		block = block.parentElement;
	return block;
}

/** Whether `range`, over the text nodes `nodes`, reads as one line of text, however the page wraps it. */
function isPhrase(range: Range, nodes: readonly Text[]): boolean {
	if (nodes.length > 1) {
		const block = blockOf(nodes[0]!.parentElement!);
		if (nodes.some((node) => blockOf(node.parentElement!) !== block)) return false;
		if (range.cloneContents().querySelector("br") !== null) return false;
	}
	// A line break in a paragraph's source shows as a space; in code and in a sent message it breaks the line.
	return nodes.every((node, index) => {
		const from = index === 0 ? range.startOffset : 0;
		const to = index === nodes.length - 1 ? range.endOffset : node.length;
		return (
			!node.data.slice(from, to).includes("\n") ||
			/^(normal|nowrap)$/.test(getComputedStyle(node.parentElement!).whiteSpace)
		);
	});
}

/** Every place `query` stands in the text drawn under `within`, letter case ignored. */
export function textPlaces(within: Element, query: string): Range[] {
	const ranges: Range[] = [];
	if (query.trim() === "") return ranges;
	// All the text as one, as a phrase may run through several text nodes, and where each node's starts in it.
	const nodes: Text[] = [];
	const starts: number[] = [];
	let text = "";
	const texts = document.createTreeWalker(within, NodeFilter.SHOW_TEXT);
	for (let node = texts.nextNode() as Text | null; node !== null; node = texts.nextNode() as Text | null) {
		nodes.push(node);
		starts.push(text.length);
		text += node.data;
	}
	let first = 0;
	// What the page draws around a place is asked for the places alone: a long transcript has many thousand text
	// nodes, and this runs again on every frame that changes it.
	placesIn(text.replaceAll("\n", " "), query, (start, end) => {
		while (first + 1 < nodes.length && starts[first + 1]! <= start) first++;
		let last = first;
		while (last + 1 < nodes.length && starts[last + 1]! < end) last++;
		const range = new Range();
		range.setStart(nodes[first]!, start - starts[first]!);
		range.setEnd(nodes[last]!, end - starts[last]!);
		const held = isPhrase(range, nodes.slice(first, last + 1));
		if (held) ranges.push(range);
		return held;
	});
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
