// A value kept in this browser's `localStorage`: what belongs to one window on one device (the rail's width, a
// session's pane layout, the text size). Read once, followed across tabs, and written at once, or after a pause for
// one that changes with every key. A value that is the initial one again leaves no key behind.

import { useSyncExternalStore } from "react";

/** A value kept on this device. */
export interface Stored<T> {
	read(): T;
	write(value: T): void;
	subscribe(changed: () => void): () => void;
}

/**
 * The value at `key`; `parse` answers `undefined` for anything it doesn't know, which reads as `initial`. With a
 * `pause`, storage is written that many milliseconds after the first change it hasn't got, and when the page is left.
 */
export function stored<T>(key: string, initial: T, parse: (raw: unknown) => T | undefined, pause = 0): Stored<T> {
	const listeners = new Set<() => void>();
	const initialRaw = JSON.stringify(initial);
	let known = false;
	let value = initial;
	let due: ReturnType<typeof setTimeout> | undefined;
	const save = () => {
		if (due !== undefined) {
			clearTimeout(due);
			due = undefined;
			window.removeEventListener("pagehide", save);
		}
		try {
			const raw = JSON.stringify(value);
			if (raw === initialRaw) localStorage.removeItem(key);
			else localStorage.setItem(key, raw);
		} catch {
			// No storage, or no room in it: the value lasts for this page only.
		}
	};
	const load = () => {
		value = initial;
		try {
			const raw = localStorage.getItem(key);
			if (raw !== null) value = parse(JSON.parse(raw)) ?? initial;
		} catch {
			// Storage refused or holding something else: the initial value.
		}
	};
	const onStorage = (event: StorageEvent) => {
		if (event.key !== key && event.key !== null) return;
		load();
		for (const changed of listeners) changed();
	};
	// Followed from the first use on, also while nothing on the page shows the value: what another tab changed
	// meanwhile would be missed, and the old value shown again.
	const follow = () => {
		if (known) return;
		known = true;
		window.addEventListener("storage", onStorage);
		load();
	};
	return {
		read: () => {
			follow();
			return value;
		},
		write: (next) => {
			follow();
			value = next;
			if (pause === 0) save();
			else if (due === undefined) {
				due = setTimeout(save, pause);
				window.addEventListener("pagehide", save);
			}
			for (const changed of listeners) changed();
		},
		subscribe: (changed) => {
			follow();
			listeners.add(changed);
			return () => {
				listeners.delete(changed);
			};
		},
	};
}

/** A stored value and its setter, following changes from anywhere. */
export function useStored<T>(store: Stored<T>): [T, (value: T) => void] {
	return [useSyncExternalStore(store.subscribe, store.read), store.write];
}
