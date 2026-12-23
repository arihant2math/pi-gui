// From Pi Roam (apps/roam/plugins/coding/rail-width.ts), the width kept in this device's `localStorage`.
//
// The desktop sidebar's width as the person drags its border. Set once a drag ends, not at every move; none kept:
// the sidebar's own default (its stylesheet's).

import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useState } from "react";
import { stored, useStored } from "../kit/stored.ts";

/**
 * The sidebar's width (px; `undefined`: the default), what it measures now (px, for the splitter's value), and the
 * splitter's handlers.
 */
export type RailWidth = {
	readonly width: number | undefined;
	readonly measured: number;
	readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
};

/** The width the person set (px; `null`: the default; the stylesheet clamps it to its least and most). */
const width = stored<number | null>("pi-gui.rail-width", null, (raw) =>
	typeof raw === "number" && raw >= 0 ? raw : undefined,
);

/** How far an arrow key moves the border (px). */
const KEY_STEP = 16;

/** The sidebar's width and how its splitter changes it; `sidebar` is its element, measured when a drag starts. */
export function useRailWidth(sidebar: { readonly current: HTMLElement | null }): RailWidth {
	const [kept, keep] = useStored(width);
	// While a drag moves the border: its width, kept once it ends.
	const [dragged, setDragged] = useState<number | undefined>(undefined);
	const [measured, setMeasured] = useState(0);
	// The splitter says the width laid out: the default's, or one the stylesheet clamped.
	useLayoutEffect(() => {
		const element = sidebar.current;
		if (element !== null) setMeasured(Math.round(element.getBoundingClientRect().width));
	});
	return {
		width: dragged ?? kept ?? undefined,
		measured,
		onPointerDown: (event) => {
			const element = sidebar.current;
			if (event.button !== 0 || element === null) return;
			event.preventDefault();
			const handle = event.currentTarget;
			handle.setPointerCapture(event.pointerId);
			const from = event.clientX;
			const start = element.getBoundingClientRect().width;
			// The sidebar is at the app's start: a drag towards the end widens it.
			const move = (moved: globalThis.PointerEvent) => setDragged(Math.max(0, start + (moved.clientX - from)));
			const end = (ended: globalThis.PointerEvent) => {
				handle.removeEventListener("pointermove", move);
				handle.removeEventListener("pointerup", end);
				handle.removeEventListener("pointercancel", end);
				keep(Math.max(0, start + (ended.clientX - from)));
				setDragged(undefined);
			};
			handle.addEventListener("pointermove", move);
			handle.addEventListener("pointerup", end);
			handle.addEventListener("pointercancel", end);
		},
		onKeyDown: (event) => {
			const step = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[event.key];
			const element = sidebar.current;
			if (step === undefined || element === null) return;
			event.preventDefault();
			keep(Math.max(0, element.getBoundingClientRect().width + step));
		},
	};
}
