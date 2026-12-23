// From Pi Roam (apps/roam/plugins/subagents/elapsed.tsx): the time is a plain number of milliseconds, the words are
// this area's.
//
// How long a subagent's run has gone on, counting each second (the list's running rows, a running call's step). One
// clock ticks for every shown count, its timer running only while one is shown; each count writes its text into its
// element, so a tick renders nothing.

import { useLayoutEffect, useRef } from "react";
import { messages } from "./messages.ts";

/**
 * The time since `from`, never below 0 (the host's clock and the page's may differ). Hidden from screen readers: a
 * name changing each second would be read again each second; the words beside it say what runs.
 */
export function Elapsed({ from }: { readonly from: number }) {
	const element = useRef<HTMLSpanElement>(null);
	// Before the first paint, so the count never shows blank.
	useLayoutEffect(() => {
		const write = () => {
			if (element.current !== null)
				element.current.textContent = messages.elapsed(Math.max(0, Math.floor((Date.now() - from) / 1000)));
		};
		write();
		return seconds.subscribe(write);
	}, [from]);
	return <span aria-hidden data-subagents-elapsed="" ref={element} />;
}

/** One clock for every shown count: its listeners called each second while any is subscribed. */
const seconds = secondClock();

/** A second clock: one timer while it has listeners, none without. */
function secondClock() {
	const listeners = new Set<() => void>();
	let timer: ReturnType<typeof setInterval> | undefined;
	return {
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			timer ??= setInterval(() => {
				for (const tick of listeners) tick();
			}, 1000);
			return () => {
				listeners.delete(listener);
				if (listeners.size > 0) return;
				clearInterval(timer);
				timer = undefined;
			};
		},
	};
}
