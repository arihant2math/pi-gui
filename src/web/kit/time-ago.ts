// From Pi Roam (apps/roam/plugins/sessions/time-ago.ts): the time is a plain number of milliseconds, the words are
// English, the reader's locale is the browser's, and a time weeks or years back is said in weeks or years (pi's
// sessions stay for good).
//
// How long ago something happened, as session lists show it (`TimeAgo`, target §20 "Sessions in lists"): "now" under
// a minute, else its largest whole unit. One minute clock keeps every shown time current; its timer runs only while
// one is shown.

import { createElement, type HTMLAttributes, useSyncExternalStore } from "react";
import { messages } from "./messages.ts";

/** How long ago `at` (epoch milliseconds) was, in a span with `props` (see the file's head). */
export function TimeAgo({ at, ...props }: { readonly at: number } & HTMLAttributes<HTMLSpanElement>) {
	const now = useSyncExternalStore(minutes.subscribe, minutes.read, minutes.read);
	const minutesAgo = Math.floor((now - at) / MINUTE);
	return createElement("span", props, minutesAgo < 1 ? messages.underAMinute : ago(minutesAgo));
}

/** At least a minute as its largest whole unit, narrow ("2m", "1h", "3d", "5w", "2y") in the browser's language. */
function ago(minutes: number): string {
	const [count, unit] =
		minutes < 60
			? [minutes, "minute"]
			: minutes < 24 * 60
				? [Math.floor(minutes / 60), "hour"]
				: minutes < 14 * DAY
					? [Math.floor(minutes / DAY), "day"]
					: minutes < 365 * DAY
						? [Math.floor(minutes / (7 * DAY)), "week"]
						: [Math.floor(minutes / (365 * DAY)), "year"];
	return formatOf(unit).format(count);
}

/** The formats made, by unit: one each, not one per render. */
const formats = new Map<string, Intl.NumberFormat>();

/** `unit`'s narrow format. */
function formatOf(unit: string): Intl.NumberFormat {
	let format = formats.get(unit);
	if (format === undefined) {
		format = new Intl.NumberFormat(undefined, { style: "unit", unit, unitDisplay: "narrow" });
		formats.set(unit, format);
	}
	return format;
}

const MINUTE = 60_000;

/** A day, in minutes. */
const DAY = 24 * 60;

/** One clock for every shown time: the time, read again each minute while any is shown. */
const minutes = minuteClock();

/**
 * A minute clock for `useSyncExternalStore`: its timer runs only while it has subscribers; without one it reads the
 * time to the minute (the same snapshot within a minute, as the store needs), so a time shown after a quiet spell is
 * current from its first frame.
 */
function minuteClock() {
	let now = thisMinute();
	let timer: ReturnType<typeof setInterval> | undefined;
	const listeners = new Set<() => void>();
	return {
		read: () => (timer === undefined ? thisMinute() : now),
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			if (timer === undefined) {
				now = thisMinute();
				timer = setInterval(() => {
					now = Date.now();
					for (const notify of listeners) notify();
				}, MINUTE);
			}
			return () => {
				listeners.delete(listener);
				if (listeners.size > 0) return;
				clearInterval(timer);
				timer = undefined;
			};
		},
	};
}

/** The time now, to the minute. */
function thisMinute(): number {
	return Math.floor(Date.now() / MINUTE) * MINUTE;
}
