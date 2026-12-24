// The thread list's rules (the rail's other form, after T3 Code's sidebar), as a pure function of plain inputs: the
// sessions of every project, or of one, in one list. The active ones stand first, in the order they were started or
// came back, so none moves while it works; below them the settled ones, last settled first, a page at a time.

import type { SessionSummary } from "../../protocol/methods.ts";
import { folderNames, type RailInput, type RailSession, row } from "./rail-model.ts";
import { canSettle, isSettled } from "./settled.ts";

/** Settled's key among the folds and the pages, where a project has its folder: no path, so never a project's. */
export const SETTLED = "settled";

/** How many settled sessions show at first. */
export const SETTLED_PAGE = 10;

/** What the list is made from: the rail's inputs, the one folder it shows (none: all), and the time. */
export interface ThreadsInput extends RailInput {
	scope: string | undefined;
	now: number;
}

/** The thread list. */
export interface Threads {
	active: RailSession[];
	settled: {
		folded: boolean;
		/** The rows showing, in order. Empty while folded. */
		rows: RailSession[];
		/** How many there are, showing or not. */
		count: number;
		/** How many are not showing yet. Zero while folded. */
		more: number;
	};
	/** The one project the list shows; `undefined` for all, also when the one chosen has no session any more. */
	scope: ThreadProject | undefined;
	/** Every project, by its latest activity. */
	projects: ThreadProject[];
}

/** A project the list can be narrowed to. */
export interface ThreadProject {
	cwd: string;
	name: string;
}

/** The thread list (see the file's head). */
export function railThreads(input: ThreadsInput): Threads {
	const latest = new Map<string, number>();
	for (const { cwd, modifiedAt } of input.sessions) latest.set(cwd, Math.max(latest.get(cwd) ?? 0, modifiedAt));
	const names = folderNames([...latest.keys()]);
	const projects = [...latest]
		.sort(([, a], [, b]) => b - a)
		.map(([cwd]): ThreadProject => ({ cwd, name: names.get(cwd) ?? cwd }));
	const scope = projects.find((project) => project.cwd === input.scope);

	const active: SessionSummary[] = [];
	const settled: SessionSummary[] = [];
	for (const listed of input.sessions) {
		const held = listed.id === input.held?.key ? input.held : undefined;
		if (scope !== undefined && listed.cwd !== scope.cwd && held === undefined) continue;
		const session = { ...listed, status: input.live.get(listed.id)?.status ?? listed.status };
		const away = held === undefined ? isSettled(session, input.now) : held.settle === "unsettle";
		(away ? settled : active).push(session);
	}
	active.sort((a, b) => startedAt(b) - startedAt(a));
	settled.sort((a, b) => settledAt(b) - settledAt(a));

	const drawn = (session: SessionSummary): RailSession => ({
		...row(session, 0, input),
		project: names.get(session.cwd) ?? session.cwd,
		fork: session.parentFile !== undefined,
	});
	const folded = input.folds[SETTLED] ?? false;
	// While the section is open the selected session and the held one always show, as in an open project.
	const selected = settled.findIndex((session) => session.id === input.selected);
	const held = settled.findIndex((session) => session.id === input.held?.key);
	const limit = folded ? 0 : Math.max(input.shown[SETTLED] ?? SETTLED_PAGE, selected + 1, held + 1);
	return {
		active: active.map((session) => ({
			...drawn(session),
			settle: canSettle(session.status) ? ("settle" as const) : undefined,
		})),
		settled: {
			folded,
			rows: settled.slice(0, limit).map((session) => ({
				...drawn(session),
				at: settledAt(session),
				mark: "idle" as const,
				settle: "unsettle" as const,
			})),
			count: settled.length,
			more: folded ? 0 : Math.max(0, settled.length - limit),
		},
		scope,
		projects,
	};
}

/** When a session took its place among the active ones. */
function startedAt(session: SessionSummary): number {
	return Math.max(session.createdAt, session.activeAt ?? 0);
}

/** When a session was settled; one that settled by itself counts from its last message. */
function settledAt(session: SessionSummary): number {
	return session.settledAt ?? session.modifiedAt;
}
