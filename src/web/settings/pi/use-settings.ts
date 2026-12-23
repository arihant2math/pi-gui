// What pi's settings files hold, for the General section: the person's file and, in a trusted project, the project's,
// from the page's settings (stores/settings.ts); and a row's write of one key to one file.

import { useCallback, useMemo } from "react";
import { rereadSettings, useSettings } from "../../stores/settings.ts";
import { type Server, useServer } from "../../transport/server.ts";
import { messages } from "./messages.ts";
import type { Layers, Scope } from "./model.ts";

/** Saves one key in one file (`null` removes it), settling once what was read shows it; rejects with words to show. */
export type WriteSetting = (key: string, value: unknown, scope: Scope) => Promise<void>;

/** The settings files as far as they are read. */
export type SettingsState =
	| { kind: "loading" }
	| { kind: "failed"; retry: () => void }
	| { kind: "ready"; layers: Layers; write: WriteSetting };

/** Saves one key through the server; rejects with words a row shows under itself. */
export async function saveSetting(
	server: Server,
	key: string,
	value: unknown,
	scope: Scope,
	project: string | undefined,
): Promise<void> {
	try {
		await server.call("global.setSetting", { key, value, scope, cwd: scope === "project" ? project : undefined });
	} catch {
		throw new Error(messages.couldntSave);
	}
}

/** The settings files, followed; `project` is the trusted folder whose own file is read and written, if any. */
export function useSettingsLayers(project: string | undefined): SettingsState {
	const server = useServer();
	const { settings, failed } = useSettings(project);
	const write = useCallback<WriteSetting>(
		async (key, value, scope) => {
			await saveSetting(server, key, value, scope, project);
			await rereadSettings(server, project);
		},
		[server, project],
	);
	const layers = useMemo<Layers | undefined>(
		() => settings && { global: settings.global, project: settings.project },
		[settings],
	);
	if (layers !== undefined) return { kind: "ready", layers, write };
	return failed ? { kind: "failed", retry: () => void rereadSettings(server, project) } : { kind: "loading" };
}
