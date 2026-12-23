// What went wrong as a session started (a resource that didn't load, a model that had to be swapped, an extension
// that failed), said once: a notice that leaves by itself, its detail under its words when pressed. The lines stay
// to be read in the Session info pane.

import { useEffect, useSyncExternalStore } from "react";
import type { Diagnostic } from "../../protocol/session.ts";
import { notify } from "../notices/notices.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { messages } from "./messages.ts";

/** The lines already said on this page, by session: a session shown again doesn't say them twice. */
const said = new Set<string>();

const WORST = ["info", "warning", "error"] as const;

/** One line's words and what is under them. */
function lines({ message, detail }: Diagnostic): string {
	return detail === undefined ? message : `${message}\n${detail}`;
}

/** Shows a notice for the lines of `session`'s diagnostics not said yet. */
export function useStartupNotice(session: string): void {
	const open = useOpenSessions();
	const diagnostics = useSyncExternalStore(
		open.subscribe,
		() => open.read(session)?.conversations.get("main")?.session.diagnostics,
	);
	useEffect(() => {
		const fresh = (diagnostics ?? []).filter((each) => !said.has(`${session}\n${each.message}`));
		const first = fresh[0];
		if (first === undefined) return;
		for (const each of fresh) said.add(`${session}\n${each.message}`);
		const level = WORST[Math.max(...fresh.map((each) => WORST.indexOf(each.level)))] ?? "info";
		if (fresh.length === 1) notify(level, first.message, { detail: first.detail });
		else notify(level, messages.startupProblems(fresh.length), { detail: fresh.map(lines).join("\n\n") });
	}, [session, diagnostics]);
}
