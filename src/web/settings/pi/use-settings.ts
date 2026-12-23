// What pi's settings files hold, for the General section: the person's file and, in a trusted project, the project's,
// read when the section opens and again whenever a setting changes anywhere; and a row's write of one key to one file.

import { useCallback, useEffect, useState } from "react";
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
	const [read, setRead] = useState<{ project: string | undefined; layers: Layers } | "failed">();
	const load = useCallback(async () => {
		try {
			const { global, project: projects } = await server.call("global.settings", { cwd: project });
			setRead({ project, layers: { global, project: projects } });
		} catch {
			setRead((now) => (now === undefined || now === "failed" || now.project !== project ? "failed" : now));
		}
	}, [server, project]);
	useEffect(() => {
		void load();
		return server.on("global.changed", ({ what }) => {
			if (what === "settings") void load();
		});
	}, [server, load]);
	const write = useCallback<WriteSetting>(
		async (key, value, scope) => {
			await saveSetting(server, key, value, scope, project);
			await load();
		},
		[server, project, load],
	);
	if (read === "failed")
		return {
			kind: "failed",
			retry: () => {
				setRead(undefined);
				void load();
			},
		};
	// What was read for another folder is not this one's.
	if (read === undefined || read.project !== project) return { kind: "loading" };
	return { kind: "ready", layers: read.layers, write };
}
