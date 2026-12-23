// A `Server` for the fixture page: answers calls from a table of functions and never touches the network. A method
// without an answer never settles, which is a view's loading state; `fails` gives a failed one.

import type { Events, Methods } from "../../protocol/methods.ts";
import type { Server } from "../transport/server.ts";

/** What a fake server answers, per method. */
export type Answers = {
	[M in keyof Methods]?: (params: Methods[M]["params"]) => Methods[M]["result"] | Promise<Methods[M]["result"]>;
};

/** A fake server, and a way to push events as a real one would. */
export interface FakeServer extends Server {
	push<E extends keyof Events>(event: E, data: Events[E], session?: string): void;
}

/** A server answering from `answers`. */
export function fakeServer(answers: Answers): FakeServer {
	type Handler = (data: unknown, session: string | undefined) => void;
	const handlers = new Map<string, Set<Handler>>();
	return {
		call<M extends keyof Methods>(method: M, params: Methods[M]["params"]) {
			const answer = answers[method];
			if (answer === undefined) return new Promise<Methods[M]["result"]>(() => {});
			// A short wait, as a real answer has: a view's pending state shows for a moment.
			return new Promise<Methods[M]["result"]>((resolve) => setTimeout(resolve, 30)).then(() => answer(params));
		},
		on<E extends keyof Events>(event: E, handler: (data: Events[E], session: string | undefined) => void) {
			const set = handlers.get(event) ?? new Set<Handler>();
			handlers.set(event, set);
			set.add(handler as Handler);
			return () => set.delete(handler as Handler);
		},
		push(event, data, session) {
			for (const handler of handlers.get(event) ?? []) handler(data, session);
		},
	};
}

/** An answer that fails with `why`. */
export function fails(why: string): () => never {
	return () => {
		throw new Error(why);
	};
}
