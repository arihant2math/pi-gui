// The models a person can choose, page-wide: read once per connection while a picker shows, and again when the
// sign-ins or the catalog change. A list read before stays while it is read again, and if that fails.

import { useSyncExternalStore } from "react";
import type { ModelInfo } from "../../../../protocol/methods.ts";
import { errorText } from "../../../notices/notices.ts";
import { type Server, useServer } from "../../../transport/server.ts";

/** The page's models: on their way, not to be had, or here with each provider's name by its id. */
export type Models =
	| { kind: "loading" }
	| { kind: "failed"; why: string }
	| { kind: "ready"; models: readonly ModelInfo[]; providerNames: ReadonlyMap<string, string> };

interface ModelsStore {
	read(): Models;
	subscribe(changed: () => void): () => void;
	load(): void;
}

const LOADING: Models = { kind: "loading" };
const stores = new WeakMap<Server, ModelsStore>();

function storeOf(server: Server): ModelsStore {
	const before = stores.get(server);
	if (before !== undefined) return before;
	let value = LOADING;
	let unfollow: (() => void) | undefined;
	const listeners = new Set<() => void>();
	const set = (next: Models) => {
		value = next;
		for (const changed of listeners) changed();
	};
	const load = () => {
		Promise.all([server.call("global.models", null), server.call("global.providers", null)]).then(
			([models, providers]) =>
				set({ kind: "ready", models, providerNames: new Map(providers.map(({ id, name }) => [id, name])) }),
			(error) => {
				if (value.kind !== "ready") set({ kind: "failed", why: errorText(error) });
			},
		);
	};
	const store: ModelsStore = {
		read: () => value,
		load,
		subscribe: (changed) => {
			if (listeners.size === 0) {
				unfollow = server.on("global.changed", ({ what }) => {
					if (what === "models" || what === "auth") load();
				});
				load();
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

/** Reads the page's models again: a failed reading's Retry. */
export function reloadModels(server: Server): void {
	storeOf(server).load();
}

const unfollowed = () => () => {};

/** The page's models, followed while this component shows; with `follow` off, only what is read already. */
export function useModels(follow = true): Models {
	const store = storeOf(useServer());
	return useSyncExternalStore(follow ? store.subscribe : unfollowed, store.read);
}
