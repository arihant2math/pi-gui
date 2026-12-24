// What the person has entered in the requests that wait, by request id: a session's screen goes when another one is
// looked at, and its request waits on with what was entered in it. Kept in this page only.

import { useEffect, useState } from "react";
import { useOpenSessions } from "../stores/open-sessions.ts";

const entered = new Map<string, unknown>();

/** State that starts as what was entered for the request `id` before, else as `initial`; without an `id` it isn't kept. */
export function useEntered<T>(id: string | undefined, initial: T) {
	const state = useState<T>(() => (id !== undefined && entered.has(id) ? (entered.get(id) as T) : initial));
	const [value] = state;
	useEffect(() => {
		if (id !== undefined) entered.set(id, value);
	}, [id, value]);
	return state;
}

/** Forgets what was entered for the request `id` once it goes because it is over, not because its session's screen does. */
export function useForgetEntered(session: string, id: string): void {
	const sessions = useOpenSessions();
	useEffect(
		() => () => {
			const open = sessions.read(session);
			if (open?.status === "open" && !open.requests.some((each) => each.request.id === id)) entered.delete(id);
		},
		[sessions, session, id],
	);
}
