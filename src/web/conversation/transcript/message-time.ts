// When a message was sent, as every row with a time shows it. From Pi Roam's plugins/transcript/message-time.ts.

import { messages } from "./messages.ts";

/** A message's time: what the row shows, and the machine-readable `dateTime`. */
export interface MessageTime {
	readonly label: string;
	readonly dateTime: string;
}

const DAY_MS = 86_400_000;

function dayStart(date: Date): number {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * When `at` was, by its distance from today: the time alone today, "Yesterday" before it, the weekday within a week,
 * the day within the year, the day and year before. None for a time that is no time (a stored message may lack it).
 */
export function messageTime(at: number): MessageTime | undefined {
	if (!Number.isFinite(at) || at <= 0) return undefined;
	const date = new Date(at);
	const now = new Date();
	const days = Math.round((dayStart(now) - dayStart(date)) / DAY_MS);
	const label =
		days <= 0
			? messages.sentToday(at)
			: days === 1
				? messages.sentYesterday(at)
				: days < 7
					? messages.sentThisWeek(at)
					: date.getFullYear() === now.getFullYear()
						? messages.sentThisYear(at)
						: messages.sentBefore(at);
	return { label, dateTime: date.toISOString() };
}
