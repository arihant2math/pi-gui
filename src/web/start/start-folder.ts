// The folder a new session starts in: the one the address names, else the one used last on this device, else the
// one the person worked in most recently, else the home folder.

import { useEffect, useState } from "react";
import { stored } from "../kit/stored.ts";
import { useServer } from "../transport/server.ts";

/** The folder the last new session started in, on this device. */
export const lastFolder = stored<string | null>("pi-gui.start-folder", null, (raw) =>
	typeof raw === "string" ? raw : undefined,
);

/** The start screen's folder and how far finding it got. */
export type StartFolder = { kind: "loading" } | { kind: "none" } | { kind: "ready"; cwd: string };

/** The folder to start in; `named` is the address's. */
export function useStartFolder(named: string | undefined): StartFolder {
	const server = useServer();
	const known = named ?? lastFolder.read() ?? undefined;
	const [found, setFound] = useState<StartFolder>({ kind: "loading" });
	useEffect(() => {
		if (known !== undefined) return;
		let gone = false;
		server
			.call("fs.recentFolders", null)
			.then(async ([recent]) => recent ?? (await server.call("global.info", null)).home)
			.then(
				(cwd) => (gone ? undefined : setFound({ kind: "ready", cwd })),
				() => (gone ? undefined : setFound({ kind: "none" })),
			);
		return () => {
			gone = true;
		};
	}, [server, known]);
	return known === undefined ? found : { kind: "ready", cwd: known };
}
