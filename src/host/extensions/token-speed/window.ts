// From pi-token-speed (MIT), src/core/sliding-window.ts.
//
// Tokens per second over the last stretch of a stream: the tokens that arrived inside the window, over the time from
// the first of them until now.

/** The shortest time a rate is taken over, in milliseconds: one chunk alone says nothing about speed. */
const SHORTEST_SPAN = 100;

/** A sliding window over the tokens of one stream. */
export class SlidingWindow {
	private readonly windowMs: number;
	private readonly events: { time: number; tokens: number }[] = [];
	/** The index of the first event still inside the window. */
	private first = 0;
	/** The tokens of the events from `first` on. */
	private sum = 0;

	constructor(windowMs: number) {
		this.windowMs = windowMs;
	}

	/** `tokens` arrived at `now`. */
	record(tokens: number, now: number): void {
		this.events.push({ time: now, tokens });
		this.sum += tokens;
	}

	/** Tokens per second at `now`; 0 when nothing arrived inside the window. */
	rate(now: number): number {
		const { events } = this;
		while (this.first < events.length && events[this.first].time < now - this.windowMs)
			this.sum -= events[this.first++].tokens;
		if (this.first >= events.length || this.sum === 0) return 0;
		let from = events[this.first].time;
		// Everything in the window came at once, flushed after a stall: the time before the burst counts too.
		if (from === events[events.length - 1].time && this.first > 0) from = events[this.first - 1].time;
		return (1000 * this.sum) / Math.max(now - from, SHORTEST_SPAN);
	}
}
