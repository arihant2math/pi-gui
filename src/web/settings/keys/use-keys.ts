// What the Keyboard shortcuts section gathers from outside the page: pi's key for each of its actions, read when
// the section opens and again whenever `keybindings.json` changes, and the keys the extensions of the session under
// the modal bound.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOpenSessions } from "../../stores/open-sessions.ts";
import { useServer } from "../../transport/server.ts";
import { useSettingsFolder } from "../folder.ts";
import type { ExtensionShortcut } from "./key-rows.ts";

/** How far reading pi's keys got; `broken` is what is wrong with `keybindings.json` when pi couldn't read it. */
export type PiKeysState =
	| { kind: "loading" }
	| { kind: "failed" }
	| { kind: "ready"; keys: Record<string, string[]>; broken: string | undefined };

/** pi's keys, followed, and `read` to read them again. */
export function usePiKeys(): { state: PiKeysState; read: () => void } {
	const server = useServer();
	const [state, setState] = useState<PiKeysState>({ kind: "loading" });
	const latest = useRef(0);
	const read = useCallback(() => {
		const mine = ++latest.current;
		server.call("global.keybindings", null).then(
			({ keys, error }) => mine === latest.current && setState({ kind: "ready", keys, broken: error }),
			() => mine === latest.current && setState({ kind: "failed" }),
		);
	}, [server]);
	useEffect(() => {
		read();
		const stop = server.on("global.changed", ({ what }) => {
			if (what === "keybindings") read();
		});
		return () => {
			// An answer still out is of a section that closed.
			latest.current++;
			stop();
		};
	}, [server, read]);
	return { state, read };
}

/** The keys the extensions of the session under the modal bound; none without an open session. */
export function useExtensionShortcuts(): readonly ExtensionShortcut[] | undefined {
	const { session } = useSettingsFolder();
	const sessions = useOpenSessions();
	return useSyncExternalStore(sessions.subscribe, () =>
		session === undefined ? undefined : sessions.read(session)?.conversations.get("main")?.session.shortcuts,
	);
}
