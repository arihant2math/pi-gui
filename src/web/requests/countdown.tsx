// How long until a request closes on its own, at the end of its card's head: "Closes in 42s". One second clock keeps
// every shown countdown current; its timer runs only while one is shown.

import { useSyncExternalStore } from "react";
import styles from "./countdown.module.css";
import { messages } from "./messages.ts";

/** The time left until `timeoutAt` (epoch milliseconds), marked in its last seconds; nothing once it is over. */
export function Countdown({ timeoutAt }: { timeoutAt: number }) {
	const now = useSyncExternalStore(seconds.subscribe, seconds.read);
	const left = Math.ceil((timeoutAt - now) / SECOND);
	if (left <= 0) return null;
	return (
		<span className={styles.countdown} data-ending={left <= ENDING ? "" : undefined} role="timer">
			{messages.closesIn(left)}
		</span>
	);
}

const SECOND = 1000;

/** The seconds left from which a countdown takes the warning colour. */
const ENDING = 10;

/** One clock for every shown countdown: the time, read again each second while any is shown. */
const seconds = secondClock();

/**
 * A second clock for `useSyncExternalStore`: its timer runs only while it has subscribers; without one it reads the
 * time to the second (the same snapshot within a second, as the store needs).
 */
function secondClock() {
	let now = thisSecond();
	let timer: ReturnType<typeof setInterval> | undefined;
	const listeners = new Set<() => void>();
	return {
		read: () => (timer === undefined ? thisSecond() : now),
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			if (timer === undefined) {
				now = thisSecond();
				timer = setInterval(() => {
					now = Date.now();
					for (const notify of listeners) notify();
				}, SECOND);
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

/** The time now, to the second. */
function thisSecond(): number {
	return Math.floor(Date.now() / SECOND) * SECOND;
}
