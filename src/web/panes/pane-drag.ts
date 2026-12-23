// From Pi Roam (apps/roam/plugins/layout/pane-drag.ts), without drags from outside the layout and without nested
// layouts; Escape is heard on the pressed element (a tab, focused by its press), not on the window.
//
// Drags on the pane layout: where a point falls, and how a pointer's drag is followed. Pointer events, so mouse, pen
// and touch alike.

import type { ComponentType } from "react";
import type { PaneEdge, PaneGroupId, PaneId } from "./tree.ts";

/**
 * Where a dragged pane would drop on the layout: into a group's tab bar before a tab drawn there (`null`: after the
 * last), or on its body's edge or middle.
 */
export type DropTarget =
	| { readonly kind: "tabs"; readonly paneGroup: PaneGroupId; readonly before: PaneId | null }
	| { readonly kind: "body"; readonly paneGroup: PaneGroupId; readonly edge: PaneEdge | "center" };

/** What a drag shows while it moves: its pane's icon and title, beside the pointer. */
export type Ghost = {
	readonly title: string;
	readonly icon?: ComponentType;
	readonly x: number;
	readonly y: number;
};

/** How close to a body's edge (a share of its size) a drop splits there. */
const EDGE = 0.25;

/**
 * The place (`x`, `y`) names on the group under it: its tab bar before the first drawn tab whose middle is right of
 * the point, else its body's edge or middle; `undefined` over no group.
 */
export function dropAt(x: number, y: number): DropTarget | undefined {
	const element = document.elementFromPoint(x, y);
	const group = element?.closest<HTMLElement>("[data-pane-group]");
	// The group's element carries its id (`data-pane-group`, the layout's own): read back as one here.
	const paneGroup = group?.dataset.paneGroup as PaneGroupId | undefined;
	if (element === null || group === null || group === undefined || paneGroup === undefined) return undefined;
	const bar = element.closest("[data-pane-tabs]");
	if (bar !== null) {
		const before = [...bar.querySelectorAll<HTMLElement>("[data-pane-tab]")].find((tab) => {
			const box = tab.getBoundingClientRect();
			return x < box.left + box.width / 2;
		});
		// A tab's element carries its pane's id (`data-pane-tab`): read back as one here.
		return { kind: "tabs", paneGroup, before: (before?.dataset.paneTab as PaneId | undefined) ?? null };
	}
	const body = group.querySelector(":scope > [data-pane-body]")?.getBoundingClientRect();
	if (body === undefined) return undefined;
	const across = (x - body.left) / body.width;
	const down = (y - body.top) / body.height;
	const edges: readonly (readonly [PaneEdge, number])[] = [
		["left", across],
		["right", 1 - across],
		["top", down],
		["bottom", 1 - down],
	];
	const [edge, distance] = [...edges].sort((a, b) => a[1] - b[1])[0];
	return { kind: "body", paneGroup, edge: distance < EDGE ? edge : "center" };
}

/** How far (px) a pointer moves before it drags. */
const DRAG_START = 6;

/** The press a drag begins with: its pointer, where it was, and the element it was on. */
export type DragPress = {
	readonly pointerId: number;
	readonly clientX: number;
	readonly clientY: number;
	readonly currentTarget: HTMLElement;
};

/**
 * Follows a pointer drag begun by `event` (its button pressed): `moved` with each position once it passed `DRAG_START`,
 * then `ended` with the last one, or with `undefined` when it was cancelled (Escape while the pressed element has the
 * focus, the browser taking the pointer).
 * The pointer is captured by the pressed element: without it a frame under the pointer (a widget's, a page's) takes its
 * moves and its release, and the drag never ends. Listened to at the window: a pane's own handlers (a canvas drawing)
 * may stop the pointer's events bubbling. Answers its detach: the drag stops listening and calls nothing more (the
 * layout that began it unmounted).
 */
export function followDrag(
	event: DragPress,
	moved: (x: number, y: number) => void,
	ended: (at: { readonly x: number; readonly y: number } | undefined) => void,
): () => void {
	const { pointerId, clientX, clientY, currentTarget } = event;
	currentTarget.setPointerCapture(pointerId);
	let dragging = false;
	const move = (next: PointerEvent) => {
		if (next.pointerId !== pointerId) return;
		if (!dragging && Math.hypot(next.clientX - clientX, next.clientY - clientY) < DRAG_START) return;
		dragging = true;
		moved(next.clientX, next.clientY);
	};
	const detach = () => {
		window.removeEventListener("pointermove", move, true);
		window.removeEventListener("pointerup", up, true);
		window.removeEventListener("pointercancel", cancel, true);
		currentTarget.removeEventListener("keydown", key);
	};
	const stop = (at: { readonly x: number; readonly y: number } | undefined) => {
		detach();
		ended(dragging ? at : undefined);
	};
	const up = (next: PointerEvent) => {
		if (next.pointerId === pointerId) stop({ x: next.clientX, y: next.clientY });
	};
	const cancel = (next: PointerEvent) => {
		if (next.pointerId === pointerId) stop(undefined);
	};
	const key = (next: KeyboardEvent) => {
		if (next.key === "Escape") stop(undefined);
	};
	window.addEventListener("pointermove", move, true);
	window.addEventListener("pointerup", up, true);
	window.addEventListener("pointercancel", cancel, true);
	currentTarget.addEventListener("keydown", key);
	return detach;
}

/**
 * Swallows the click a pointer's release makes on `source` (a tab a drag began on, its click its press's show): the
 * next pointer click (`detail` above 0: a keyboard's activation has 0) on it or inside it, and none after its next
 * pointer press, which begins a click of its own. Heard on `source` itself, never the window: a drag released away
 * from it leaves its listeners on it, gone with it, and nothing else keeps it or this code.
 */
export function swallowClick(source: Element): void {
	const done = () => {
		source.removeEventListener("click", click, true);
		source.removeEventListener("pointerdown", done, true);
	};
	const click = (event: Event) => {
		// A click is a `MouseEvent`; an element's own listener is typed with plain `Event`.
		if ((event as MouseEvent).detail === 0) return;
		event.preventDefault();
		event.stopPropagation();
		done();
	};
	source.addEventListener("click", click, true);
	source.addEventListener("pointerdown", done, true);
}
