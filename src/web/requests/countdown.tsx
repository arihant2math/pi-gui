// How long until a request closes on its own, at the end of its card's head: "Closes in 42s". One second clock keeps
// every shown countdown current; its timer runs only while one is shown.

import { useSyncExternalStore } from "react";
import styles from "./countdown.module.css";
import { messages } from "./messages.ts";

/** The time left until `timeoutAt` (epoch milliseconds), marked in its last seconds; nothing once it is over. */
export function Countdown({ timeoutAt }: { timeoutAt: number }) {
	// Counted from the time itself, not the clock's last tick: that is up to a second old, and would show one too many.
	const left = useSyncExternalStore(eachSecond, () => Math.ceil((timeoutAt - Date.now()) / SECOND));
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

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

/** One clock for every shown countdown, for `useSyncExternalStore`: its timer runs only while it has subscribers. */
function eachSecond(listener: () => void): () => void {
	listeners.add(listener);
	timer ??= setInterval(() => {
		for (const notify of listeners) notify();
	}, SECOND);
	return () => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		clearInterval(timer);
		timer = undefined;
	};
}
