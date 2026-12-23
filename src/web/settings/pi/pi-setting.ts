// A pi setting as the page obeys it: the value that holds for the person (their file's, else pi's default), read once
// per connection and again whenever a setting changes. Views that behave by a setting read it here (the transcript's
// Mermaid diagrams, the changelog after an update).

import { useSyncExternalStore } from "react";
import { type Server, useServer } from "../../transport/server.ts";
import { valueAt } from "./model.ts";
import { settingAt, type Value } from "./settings.ts";

interface Store {
	/** The person's merged settings; `undefined` until they are read. */
	settings: Record<string, unknown> | undefined;
	listeners: Set<() => void>;
	/** Reads them again; settles once they are in. */
	read(): Promise<void>;
}

const stores = new WeakMap<Server, Store>();

function storeOf(server: Server): Store {
	const known = stores.get(server);
	if (known !== undefined) return known;
	const store: Store = {
		settings: undefined,
		listeners: new Set(),
		read: () =>
			server.call("global.settings", {}).then(
				({ merged }) => {
					store.settings = merged;
					for (const changed of store.listeners) changed();
				},
				// Without an answer the page keeps what it had: pi's defaults at first.
				() => {},
			),
	};
	stores.set(server, store);
	void store.read();
	server.on("global.changed", ({ what }) => {
		if (what === "settings") void store.read();
	});
	return store;
}

/** Reads the person's settings again, for a write that waits until the page shows it. */
export function rereadPiSettings(server: Server): Promise<void> {
	return storeOf(server).read();
}

/** The person's settings as last read, followed; `undefined` until they are in. */
export function usePiSettings(): Record<string, unknown> | undefined {
	const store = storeOf(useServer());
	return useSyncExternalStore(
		(changed) => {
			store.listeners.add(changed);
			return () => store.listeners.delete(changed);
		},
		() => store.settings,
	);
}

/** The value of the listed setting at `key` that holds for the person: pi's default until the settings are read. */
export function usePiSetting(key: string): Value | undefined {
	const settings = usePiSettings();
	const setting = settingAt(key);
	if (setting === undefined) throw new Error(`"${key}" is not a listed setting`);
	return (settings === undefined ? undefined : valueAt(settings, setting)) ?? setting.fallback;
}
