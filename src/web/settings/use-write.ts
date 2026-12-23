// A row's writes. A row saves at once: its control shows the value asked for while the write is out, the latest
// write wins, and a write that was refused leaves its words to show under the row.

import { useRef, useState } from "react";
import { errorText } from "../notices/notices.ts";

/** What `useWrite` answers. */
export interface Write<V> {
	/** The value asked for, while its write is out. */
	asked: { value: V } | undefined;
	/** Why the latest write was refused. */
	refused: string | undefined;
	/** Runs `save` with `value`; answers whether it was saved (false also for a write a later one overtook). */
	write(value: V): Promise<boolean>;
	/** Drops the refusal and any write still out: what they were about is gone (an edit taken back). */
	forget(): void;
}

/**
 * Runs a row's writes through `save`, which rejects with the words a refusal shows. `save` should settle once the
 * value the row is given shows the change, so the row never shows the old one in between.
 */
export function useWrite<V>(save: (value: V) => unknown): Write<V> {
	const [asked, setAsked] = useState<{ value: V }>();
	const [refused, setRefused] = useState<string>();
	const latest = useRef(0);
	return {
		asked,
		refused,
		write: async (value) => {
			const mine = ++latest.current;
			setAsked({ value });
			setRefused(undefined);
			let words: string | undefined;
			try {
				await save(value);
			} catch (error) {
				words = errorText(error);
			}
			if (mine !== latest.current) return false;
			setAsked(undefined);
			setRefused(words);
			return words === undefined;
		},
		forget: () => {
			latest.current++;
			setAsked(undefined);
			setRefused(undefined);
		},
	};
}
