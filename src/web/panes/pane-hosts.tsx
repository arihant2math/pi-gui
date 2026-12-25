// Where the grid's panes are rendered (after Pi Roam's pane-splits.tsx, its portals and pane elements, shared here by
// the desktop and the phone form): each mounted pane's content is rendered at one place for the grid's life, a portal
// into an element of its own, and the body that shows the pane holds that element. So a pane whose group moves in the
// tree, or whose grid changes form as the viewport crosses the phone's width, keeps its mounted view and its state. A
// pane kept mounted while another shows stays in its body, hidden. Each pane's content is a command scope, the focused
// pane's the one keys go to while the focus is in none. A press or the page's focus arriving in a body gives its pane
// the grid's focus.

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CommandScope } from "../commands/scope.ts";
import { keepFocus, putBackFocus } from "./kept-focus.ts";
import type { PanesById } from "./pane.ts";
import styles from "./pane-hosts.module.css";
import { keepPlaces, putBackPlaces, watchScrollers } from "./scroll-places.ts";
import type { PaneId } from "./tree.ts";

/** The attribute marking a pane's own element among a body's children. */
const PANE_ELEMENT = "data-pane-element";

/**
 * Each of the `mounted` panes' own element, made once per pane while it stays mounted anywhere in the grid, dropped
 * once it isn't.
 */
export function usePaneElements(mounted: readonly PaneId[]): (pane: PaneId) => HTMLElement {
	const [elements] = useState(() => new Map<PaneId, HTMLElement>());
	// One function for the grid's life: a body's effect depends on it.
	const [elementOf] = useState(() => (pane: PaneId) => {
		let element = elements.get(pane);
		if (element === undefined) {
			element = document.createElement("div");
			element.setAttribute(PANE_ELEMENT, "");
			element.className = styles.pane;
			watchScrollers(element);
			elements.set(pane, element);
		}
		return element;
	});
	useEffect(() => {
		const still = new Set(mounted);
		for (const pane of elements.keys()) if (!still.has(pane)) elements.delete(pane);
	});
	return elementOf;
}

/** The panes' own elements in `body`. */
function paneElementsIn(body: HTMLElement): HTMLElement[] {
	return [...body.children].filter(
		(child): child is HTMLElement => child instanceof HTMLElement && child.hasAttribute(PANE_ELEMENT),
	);
}

/**
 * What takes the focus itself on a press (a press on anything else focuses its pane's body): a field, an editable
 * element, a control, an element with a tab index of its own; not a pane's body.
 */
const FOCUSABLE = [
	"a[href]",
	"button",
	"input",
	"select",
	"textarea",
	"[contenteditable]:not([contenteditable='false'])",
	"[tabindex]:not([data-pane-body])",
].join(", ");

/**
 * A body: it holds the elements of the panes `held`, the one of `shown` drawn and the others hidden, and is the query
 * container of the view in it. A press of the primary button in it, or the page's focus arriving in it, gives the pane
 * shown the grid's focus (`onFocus`); a press on nothing that takes the focus itself moves the page's focus to the
 * body, so the scrolling keys act on the pane pressed. Heard on the element, before the view: its content is
 * rendered from the grid's root, so React's events never pass here, and a view stopping a press can't keep its pane
 * from the focus.
 */
export function PaneBody({
	className,
	held,
	shown,
	elementOf,
	onFocus,
}: {
	className: string;
	held: readonly PaneId[];
	shown: PaneId | undefined;
	elementOf: (pane: PaneId) => HTMLElement;
	onFocus: (pane: PaneId) => void;
}): ReactNode {
	const body = useRef<HTMLDivElement>(null);
	// At every render, cheap where nothing changed: an element already in this body stays where it is, as moving an
	// iframe in the document loads it anew. One no longer this body's leaves (another body's effect may have taken it
	// first).
	useLayoutEffect(() => {
		const own = body.current;
		if (own === null) return;
		const elements = new Set<Element>();
		for (const pane of held) {
			const element = elementOf(pane);
			elements.add(element);
			element.hidden = pane !== shown;
			if (element.parentElement === own) continue;
			if (element.isConnected) {
				keepPlaces(element);
				keepFocus(element);
			}
			own.prepend(element);
			putBackPlaces(element);
			putBackFocus(element);
		}
		for (const child of paneElementsIn(own)) {
			if (elements.has(child)) continue;
			keepPlaces(child);
			keepFocus(child);
			child.remove();
		}
	});
	// A body that goes (its group now inside a split) takes its panes' elements out of the document with it: this
	// cleanup runs just before.
	useLayoutEffect(() => {
		const own = body.current;
		return () => {
			if (own === null) return;
			for (const child of paneElementsIn(own)) {
				keepPlaces(child);
				keepFocus(child);
			}
		};
	}, []);
	useEffect(() => {
		const own = body.current;
		if (own === null) return;
		// The pane shown is read off the element at each event: an event between a render and this effect is the new
		// pane's. The attribute carries the pane's id, read back as one here.
		const arrived = () => {
			const pane = own.dataset.pane as PaneId | undefined;
			if (pane !== undefined) onFocus(pane);
		};
		const pressed = (event: PointerEvent) => {
			if (event.button !== 0) return;
			arrived();
			const at = event.target;
			if (at instanceof Element && at.closest(FOCUSABLE) === null) own.focus({ preventScroll: true });
		};
		own.addEventListener("pointerdown", pressed, { capture: true });
		own.addEventListener("focusin", arrived);
		return () => {
			own.removeEventListener("pointerdown", pressed, { capture: true });
			own.removeEventListener("focusin", arrived);
		};
	}, [onFocus]);
	return <div className={className} data-pane={shown} data-pane-body="" ref={body} tabIndex={-1} />;
}

/** The content of each of the `mounted` panes, in its own element, as a command scope. */
export function PaneContents({
	panes,
	mounted,
	focused,
	elementOf,
}: {
	panes: PanesById;
	mounted: readonly PaneId[];
	focused: PaneId;
	elementOf: (pane: PaneId) => HTMLElement;
}): ReactNode {
	return mounted.map((pane) =>
		createPortal(
			<CommandScope className={styles.scope} preferred={pane === focused}>
				{panes.get(pane)?.content}
			</CommandScope>,
			elementOf(pane),
			pane,
		),
	);
}
