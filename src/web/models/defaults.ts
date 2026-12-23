// What pi starts a session with (`global.modelDefaults`), page-wide: read once per connection while something shows
// it, and again when the settings, the sign-ins or the catalog change. What was read stays while it is read again.

import { useSyncExternalStore } from "react";
import type { ModelDefaults } from "../../protocol/methods.ts";
import { errorText } from "../notices/notices.ts";
import { type Server, useServer } from "../transport/server.ts";

/** pi's model defaults: on their way, not to be had, or here. */
export type Defaults =
	| { kind: "loading" }
	| { kind: "failed"; why: string }
	| { kind: "ready"; defaults: ModelDefaults };

interface DefaultsStore {
	read(): Defaults;
	subscribe(changed: () => void): () => void;
	/** Read them again; settles once what `read` answers is the new reading. */
	load(): Promise<void>;
}

const LOADING: Defaults = { kind: "loading" };
const stores = new WeakMap<Server, DefaultsStore>();

function storeOf(server: Server): DefaultsStore {
	const before = stores.get(server);
	if (before !== undefined) return before;
	let value = LOADING;
	let unfollow: (() => void) | undefined;
	const listeners = new Set<() => void>();
	const set = (next: Defaults) => {
		value = next;
		for (const changed of listeners) changed();
	};
	const load = () =>
		server.call("global.modelDefaults", null).then(
			(defaults) => set({ kind: "ready", defaults }),
			(error) => {
				if (value.kind !== "ready") set({ kind: "failed", why: errorText(error) });
			},
		);
	const store: DefaultsStore = {
		read: () => value,
		load,
		subscribe: (changed) => {
			if (listeners.size === 0) {
				unfollow = server.on("global.changed", ({ what }) => {
					if (what === "settings" || what === "models" || what === "auth") void load();
				});
				void load();
			}
			listeners.add(changed);
			return () => {
				listeners.delete(changed);
				if (listeners.size === 0) unfollow?.();
			};
		},
	};
	stores.set(server, store);
	return store;
}

/** pi's model defaults, followed while this component shows. */
export function useModelDefaults(): Defaults {
	const store = storeOf(useServer());
	return useSyncExternalStore(store.subscribe, store.read);
}

/** Reads pi's model defaults again, after a change of them; settles once the page holds the new ones. */
export function reloadModelDefaults(server: Server): Promise<void> {
	return storeOf(server).load();
}
