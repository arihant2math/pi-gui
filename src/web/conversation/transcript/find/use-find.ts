// Finding one's way in a transcript: Find in conversation (its field's state, the rows that hold what is looked for,
// the one shown) and the jumps between the person's own messages. Both go through the list's `reveal`: it draws the
// row wherever it is and puts it in view, marked while Find shows it.

import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useCommand } from "../../../commands/commands.ts";
import type { Row } from "../../model/rows.ts";
import { matchingRows } from "../../model/search.ts";
import type { Reveal } from "../list/plain-list.tsx";
import { FindInConversation, NextPrompt, PreviousPrompt } from "./commands.ts";
import type { FindBarProps } from "./find-bar.tsx";
import { markText, textPlaces, unmarkText } from "./highlights.ts";

const NONE: readonly string[] = [];

let visits = 0;

/** A visit of the list to one row; `placed` is told once the row stands in view. */
function visitOf(placed: () => void): Reveal["visit"] {
	let over = false;
	return {
		entry: ++visits,
		resume: false,
		isPlaced: () => over,
		placed: () => {
			if (over) return;
			over = true;
			placed();
		},
	};
}

/** What a transcript draws of Find: the row its list reveals, and its bar while it is open. */
export interface Find {
	reveal: Reveal | undefined;
	bar: FindBarProps | undefined;
}

/** Find in conversation and the jumps between messages, over `rows` drawn in `scroller`. */
export function useFind(rows: readonly Row[], scroller: RefObject<HTMLElement | null>): Find {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	/** The key of the row Find shows. */
	const [current, setCurrent] = useState<string>();
	const [reveal, setReveal] = useState<Reveal>();
	const field = useRef<HTMLInputElement>(null);
	/** What had the focus when Find opened: closing gives it back. */
	const focusedBefore = useRef<Element | null>(null);
	const matches = useMemo(() => (open ? matchingRows(rows, query) : NONE), [open, rows, query]);
	const latest = useRef({ rows, matches, current, query });
	useLayoutEffect(() => {
		latest.current = { rows, matches, current, query };
	});

	/** Shows the found row `key`: once it stands in view, the first place it draws what is looked for does too. */
	const show = useCallback(
		(key: string | undefined) => {
			setCurrent(key);
			if (key === undefined) return setReveal(undefined);
			const visit = visitOf(() =>
				requestAnimationFrame(() => {
					const list = scroller.current;
					const row = list?.querySelector(`[data-row-key="${CSS.escape(key)}"]`);
					if (list == null || row == null) return;
					const [first] = textPlaces(row, latest.current.query);
					if (first === undefined) return;
					const view = list.getBoundingClientRect();
					const place = first.getBoundingClientRect();
					if (place.top < view.top || place.bottom > view.bottom)
						list.scrollTop += place.top - view.top - view.height / 3;
				}),
			);
			setReveal({ visit, key });
		},
		[scroller],
	);

	const type = useCallback(
		(typed: string) => {
			setQuery(typed);
			// The newest row first: the reader is at the conversation's end.
			show(matchingRows(latest.current.rows, typed).at(-1));
		},
		[show],
	);
	const step = useCallback(
		(by: 1 | -1) => {
			const { matches, current } = latest.current;
			if (matches.length === 0) return;
			const at = current === undefined ? -1 : matches.indexOf(current);
			show(matches[at === -1 ? (by === 1 ? 0 : matches.length - 1) : (at + by + matches.length) % matches.length]);
		},
		[show],
	);
	const close = useCallback(() => {
		setOpen(false);
		setReveal(undefined);
		const before = focusedBefore.current;
		if (before instanceof HTMLElement && before.isConnected) before.focus();
	}, []);
	useCommand(FindInConversation, () => {
		if (!open) focusedBefore.current = document.activeElement;
		// Drawn at once, so the field has the focus before the next key: what is typed right after goes into it.
		flushSync(() => setOpen(true));
		// Opened again, what was looked for stands selected, to type over; its rows are found anew.
		if (!open && query !== "") type(query);
		field.current?.select();
	});

	// While open, what is looked for is marked wherever the list draws it, again as its rows are drawn and change.
	useEffect(() => {
		const list = scroller.current;
		if (!open || list === null) return;
		const owner = {};
		let frame = 0;
		const mark = () => {
			frame = 0;
			markText(owner, textPlaces(list, query));
		};
		mark();
		const drawn = new MutationObserver(() => {
			if (frame === 0) frame = requestAnimationFrame(mark);
		});
		drawn.observe(list, { childList: true, subtree: true, characterData: true });
		return () => {
			drawn.disconnect();
			cancelAnimationFrame(frame);
			unmarkText(owner);
		};
	}, [open, query, scroller]);

	/** Puts the person's message before or after the reader's place in view. */
	const jump = (by: 1 | -1) => {
		const list = scroller.current;
		if (list === null) return;
		const indexes = new Map(rows.map((row, index) => [row.key, index]));
		// The reader's place: the last row that starts at or above the line a jump puts a message on.
		const line = list.getBoundingClientRect().top + list.clientHeight / 4 + 1;
		let here = -1;
		for (const drawn of list.querySelectorAll<HTMLElement>("[data-row-key]")) {
			if (drawn.getBoundingClientRect().top > line) break;
			here = indexes.get(drawn.dataset.rowKey!) ?? here;
		}
		const mine = (row: Row, index: number) => row.kind === "user" && (by === 1 ? index > here : index < here);
		const to = by === 1 ? rows.find(mine) : rows.findLast(mine);
		if (to === undefined) return;
		// No mark once it is there: where it stands says it.
		const visit = visitOf(() => setReveal((now) => (now?.visit === visit ? undefined : now)));
		setReveal({ visit, key: to.key });
	};
	const mine = rows.some((row) => row.kind === "user");
	useCommand(PreviousPrompt, mine ? () => jump(-1) : undefined);
	useCommand(NextPrompt, mine ? () => jump(1) : undefined);

	const at = current === undefined ? -1 : matches.indexOf(current);
	return {
		reveal,
		bar: open
			? {
					field,
					query,
					onQuery: type,
					at: at === -1 ? undefined : at + 1,
					of: matches.length,
					onStep: step,
					onClose: close,
				}
			: undefined,
	};
}
