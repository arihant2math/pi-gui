// What pi loads for a folder, gathered for the Resources section: read when the section opens and whenever pi's
// settings change, and again when asked.

import { useCallback, useEffect, useRef, useState } from "react";
import type { FolderResources } from "../../../protocol/methods.ts";
import { useServer } from "../../transport/server.ts";

/** How far reading a folder's resources got. */
export type ResourcesState = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; found: FolderResources };

/** The resources of `cwd`, followed, and `read` to read them again (it settles once they show). */
export function useResources(cwd: string | undefined): { state: ResourcesState; read: () => Promise<void> } {
	const server = useServer();
	// The latest answer, with the folder it is of: another folder's never shows.
	const [answer, setAnswer] = useState<{ cwd: string; state: ResourcesState }>();
	const latest = useRef(0);
	const read = useCallback(async () => {
		if (cwd === undefined) return;
		const mine = ++latest.current;
		const state = await server.call("global.resources", { cwd }).then(
			(found): ResourcesState => ({ kind: "ready", found }),
			(): ResourcesState => ({ kind: "failed" }),
		);
		if (mine === latest.current) setAnswer({ cwd, state });
	}, [server, cwd]);
	useEffect(() => {
		void read();
		const stop = server.on("global.changed", ({ what }) => {
			if (what === "settings") void read();
		});
		return () => {
			// An answer still out is of a folder left behind.
			latest.current++;
			stop();
		};
	}, [server, read]);
	return { state: answer !== undefined && answer.cwd === cwd ? answer.state : { kind: "loading" }, read };
}
