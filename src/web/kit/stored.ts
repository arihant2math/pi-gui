// A value kept in this browser's `localStorage`: what belongs to one window on one device (the rail's width, a
// session's pane layout, the text size). Read once, followed across tabs, and written at once.

import { useSyncExternalStore } from "react";

/** A value kept on this device. */
export interface Stored<T> {
	read(): T;
	write(value: T): void;
	subscribe(changed: () => void): () => void;
}

/** The value at `key`; `parse` answers `undefined` for anything it doesn't know, which reads as `initial`. */
export function stored<T>(key: string, initial: T, parse: (raw: unknown) => T | undefined): Stored<T> {
	const listeners = new Set<() => void>();
	let known = false;
	let value = initial;
	const load = () => {
		known = true;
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
	return {
		read: () => {
			if (!known) load();
			return value;
		},
		write: (next) => {
			known = true;
			value = next;
			try {
				localStorage.setItem(key, JSON.stringify(next));
			} catch {
				// No storage: the value lasts for this page only.
			}
			for (const changed of listeners) changed();
		},
		subscribe: (changed) => {
			if (listeners.size === 0) window.addEventListener("storage", onStorage);
			listeners.add(changed);
			return () => {
				listeners.delete(changed);
				if (listeners.size === 0) window.removeEventListener("storage", onStorage);
			};
		},
	};
}

/** A stored value and its setter, following changes from anywhere. */
export function useStored<T>(store: Stored<T>): [T, (value: T) => void] {
	return [useSyncExternalStore(store.subscribe, store.read), store.write];
}
