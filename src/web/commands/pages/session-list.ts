// How the session page lists sessions, as pi's `/resume` picker does: all of them or one folder's, only the named
// ones, and in one of three orders. Threaded puts a fork under the session it was forked from, the threads by their
// latest activity; it applies while nothing is typed, as in pi. Pure.

import type { SessionMatch, SessionSummary } from "../../../protocol/methods.ts";

/** The picker's orders, in the order pi cycles through them. */
export const SORTS = ["threaded", "recent", "relevance"] as const;

/** How the list is filtered and ordered. */
export interface ListOptions {
	/** One folder's sessions, or every folder's. */
	scope: "folder" | "all";
	/** Only sessions that were given a name. */
	named: boolean;
	sort: (typeof SORTS)[number];
	/** Each row says its file instead of its folder. */
	paths: boolean;
}

/** A session as the list shows it. */
export interface ListedSession {
	session: SessionSummary;
	/** The text around a search's hit in its messages. */
	excerpt: string | undefined;
	/** How many forks deep it stands under a session shown above it. */
	depth: number;
}

/** How many sessions the list shows. */
export const MOST_LISTED = 50;

const newestFirst = (a: SessionSummary, b: SessionSummary) => b.modifiedAt - a.modifiedAt;

/** The sessions to list while nothing is typed; `folder` is the one "this folder" means, if there is one. */
export function listSessions(
	sessions: readonly SessionSummary[],
	options: ListOptions,
	folder: string | undefined,
): ListedSession[] {
	const wanted = sessions.filter(
		(session) =>
			(options.scope === "all" || folder === undefined || session.cwd === folder) &&
			(!options.named || session.name !== undefined),
	);
	const listed =
		options.sort === "threaded"
			? threaded(wanted)
			: wanted.toSorted(newestFirst).map((session) => ({ session, excerpt: undefined, depth: 0 }));
	return listed.slice(0, MOST_LISTED);
}

/** A search's matches (the best first, as the server ranks them) as the list shows them. */
export function listMatches(matches: readonly SessionMatch[], options: ListOptions): ListedSession[] {
	const wanted = matches.filter(({ session }) => !options.named || session.name !== undefined);
	const ordered = options.sort === "recent" ? wanted.toSorted((a, b) => newestFirst(a.session, b.session)) : wanted;
	return ordered.map(({ session, excerpt }) => ({ session, excerpt, depth: 0 }));
}

/** Each thread from its first session down, a fork right under what it was forked from; the liveliest thread first. */
function threaded(sessions: readonly SessionSummary[]): ListedSession[] {
	const files = new Set(sessions.map((session) => session.file));
	const forks = Map.groupBy(sessions, (session) =>
		session.parentFile !== undefined && files.has(session.parentFile) ? session.parentFile : undefined,
	);
	const latest = new Map<string, number>();
	const latestIn = (session: SessionSummary): number => {
		const known = latest.get(session.file);
		if (known !== undefined) return known;
		// Set before its forks are asked: a file that names itself as its parent must not loop.
		latest.set(session.file, session.modifiedAt);
		const newest = Math.max(session.modifiedAt, ...(forks.get(session.file) ?? []).map(latestIn));
		latest.set(session.file, newest);
		return newest;
	};
	const listed: ListedSession[] = [];
	const seen = new Set<string>();
	const add = (session: SessionSummary, depth: number) => {
		if (seen.has(session.file)) return;
		seen.add(session.file);
		listed.push({ session, excerpt: undefined, depth });
		for (const fork of (forks.get(session.file) ?? []).toSorted(newestFirst)) add(fork, depth + 1);
	};
	for (const root of (forks.get(undefined) ?? []).toSorted((a, b) => latestIn(b) - latestIn(a))) add(root, 0);
	return listed;
}
