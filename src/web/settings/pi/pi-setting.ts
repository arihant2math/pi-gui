// A pi setting as the page obeys it: the value that holds for the person (their file's, else pi's default), from the
// page's settings (stores/settings.ts). Views that behave by a setting read it here (the transcript's Mermaid
// diagrams, the changelog after an update).

import { rereadSettings, useSettings } from "../../stores/settings.ts";
import type { Server } from "../../transport/server.ts";
import { valueAt } from "./model.ts";
import { settingAt, type Value } from "./settings.ts";

/** Reads the person's settings again, for a write that waits until the page shows it. */
export function rereadPiSettings(server: Server): Promise<void> {
	return rereadSettings(server);
}

/** The person's settings as last read, followed; `undefined` until they are in. */
export function usePiSettings(): Record<string, unknown> | undefined {
	return useSettings().settings?.merged;
}

/** The value of the listed setting at `key` that holds for the person: pi's default until the settings are read. */
export function usePiSetting(key: string): Value | undefined {
	const settings = usePiSettings();
	const setting = settingAt(key);
	if (setting === undefined) throw new Error(`"${key}" is not a listed setting`);
	return (settings === undefined ? undefined : valueAt(settings, setting)) ?? setting.fallback;
}
