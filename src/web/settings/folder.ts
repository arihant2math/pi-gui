// The folder the settings modal stands over: the session's it was opened from, else the start screen's. Sections that
// show what holds in a folder (a project's settings, the resources pi loads there) read it here.

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePlace } from "../app/router.ts";
import { useStartFolder } from "../start/start-folder.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useServer } from "../transport/server.ts";

/** The folder under the settings modal. */
export interface SettingsFolder {
	/** `undefined` while it isn't known (a session still opening, a start screen without a folder). */
	cwd: string | undefined;
	/** The open session the folder is of; none on the start screen. */
	session: string | undefined;
	/** Whether pi loads the folder's own `.pi` settings and resources. */
	trusted: boolean;
}

/** The folder under the settings modal, followed. */
export function useSettingsFolder(): SettingsFolder {
	const { route } = usePlace();
	const server = useServer();
	const sessions = useOpenSessions();
	const session = route.screen === "session" ? route.session : undefined;
	const open = useSyncExternalStore(sessions.subscribe, () =>
		session === undefined ? undefined : sessions.read(session),
	);
	const start = useStartFolder(route.screen === "start" ? route.folder : undefined);
	const cwd = session === undefined ? (start.kind === "ready" ? start.cwd : undefined) : open?.cwd;
	// The trust that held when it was asked, by folder: a folder just arrived at reads as not trusted until it is known.
	const [trust, setTrust] = useState<{ cwd: string; trusted: boolean }>();
	useEffect(() => {
		if (cwd === undefined) return;
		let gone = false;
		const read = () =>
			server.call("global.trust", { cwd }).then(
				({ trusted }) => (gone ? undefined : setTrust({ cwd, trusted: trusted === true })),
				// Without an answer the folder stays untrusted: nothing of the project's is offered.
				() => {},
			);
		void read();
		const stop = server.on("global.changed", ({ what }) => {
			if (what === "settings") void read();
		});
		return () => {
			gone = true;
			stop();
		};
	}, [server, cwd]);
	return { cwd, session, trusted: trust !== undefined && trust.cwd === cwd && trust.trusted };
}
