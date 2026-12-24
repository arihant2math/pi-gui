// What went wrong as a session started (a resource that didn't load, a model that had to be swapped, an extension
// that failed), said once: a notice that leaves by itself, its detail under its words when pressed. The lines stay
// to be read in the Session info pane.

import { useEffect, useSyncExternalStore } from "react";
import type { Diagnostic } from "../../protocol/session.ts";
import { notify } from "../notices/notices.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { messages } from "./messages.ts";

/**
 * The lines already said on this page, by session and when its host said them: a session shown again doesn't say them
 * twice, but one whose host ended says anew what its next host ran into.
 */
const said = new Set<string>();

const WORST = ["info", "warning", "error"] as const;

/** One line's words and what is under them. */
function lines({ message, detail }: Diagnostic): string {
	return detail === undefined ? message : `${message}\n${detail}`;
}

/** The lines of `session`'s diagnostics not said yet, which count as said from now on. */
export function takeUnsaid(session: string, diagnostics: readonly Diagnostic[]): Diagnostic[] {
	const key = ({ at, message }: Diagnostic) => `${session}\n${at}\n${message}`;
	const fresh = diagnostics.filter((each) => !said.has(key(each)));
	for (const each of fresh) said.add(key(each));
	return fresh;
}

/** Shows a notice for the lines of `session`'s diagnostics not said yet. */
export function useStartupNotice(session: string): void {
	const open = useOpenSessions();
	const diagnostics = useSyncExternalStore(
		open.subscribe,
		() => open.read(session)?.conversations.get("main")?.session.diagnostics,
	);
	useEffect(() => {
		const fresh = takeUnsaid(session, diagnostics ?? []);
		// The worst is named and the others are counted, so that none hides that the session's folder is gone.
		const [worst] = fresh.toSorted((a, b) => WORST.indexOf(b.level) - WORST.indexOf(a.level));
		if (worst === undefined) return;
		if (fresh.length === 1) notify(worst.level, worst.message, { detail: worst.detail });
		else {
			const text = messages.startupProblems(worst.message, fresh.length - 1);
			notify(worst.level, text, { detail: fresh.map(lines).join("\n\n") });
		}
	}, [session, diagnostics]);
}
