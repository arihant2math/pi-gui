// The rail's rules, as pure functions of plain inputs: sessions are grouped into projects (a project is a session's
// folder), projects stand by their latest activity, a project's sessions newest first with each fork under the
// session it came from, and a project shows its newest few until the person asks for more. Above them stands Recent:
// the newest sessions of every project, and any other that is working or wants the person.

import type { SessionSummary } from "../../protocol/methods.ts";
import type { KeptValues } from "../conversation/model/kept.ts";
import { messages } from "./messages.ts";

/** What a session row's end shows in the time's place; `idle` shows the time. */
export type RailMark = "idle" | "working" | "waiting" | "unread" | "failed";

/** One session row. */
export interface RailSession {
	id: string;
	/** The row's own key in the rail: a session may stand both in Recent and in its project. */
	key: string;
	/** In Recent, the name of its project, which its place there does not say. */
	project: string | undefined;
	/** The folder of the project it stands in. */
	cwd: string;
	/** Its name, else its first message, on one line; `undefined` for a session with neither yet. */
	name: string | undefined;
	file: string;
	/** When it was last active (epoch ms). */
	at: number;
	mark: RailMark;
	/** How many sessions it was forked through: 0 for one that is no fork. */
	depth: number;
	selected: boolean;
	/** Whether it was forked from another, said on its card in the thread list. */
	fork: boolean;
	/** In the thread list, which way it can go: settled, or back. Never in a project. */
	settle: "settle" | "unsettle" | undefined;
}

/** One project: a folder and its sessions. */
export interface RailProject {
	cwd: string;
	/** The folder's last path part, with enough of its parents to tell it from another project's. */
	name: string;
	folded: boolean;
	/** The rows showing, in order. Empty while folded. */
	rows: RailSession[];
	/** How many of its sessions are not showing yet. */
	more: number;
	/** Whether a session of it is working or wants the person, said on its line while it is folded. */
	mark: RailMark;
}

/** What the rail's model is made from. */
export interface RailInput {
	sessions: readonly SessionSummary[];
	/**
	 * The status of the sessions the page has open, newer than the list's. Their names stay the list's: what an open
	 * conversation calls itself may be an extension's window title, not the session's name.
	 */
	live: ReadonlyMap<string, { status: SessionSummary["status"] }>;
	unread: ReadonlySet<string>;
	/** The session the main area shows. */
	selected: string | undefined;
	/** Folds the person set, by folder: true folded, false open. Without one a project is folded, Recent open. */
	folds: Readonly<Record<string, boolean>>;
	/** How many rows each project shows, by folder, where the person asked for more. */
	shown: Readonly<Record<string, number>>;
	/** The row the person is at (its menu, a rename), as it stood then: it stays there whatever pushes it out. */
	held: RailSession | undefined;
}

/** How many of a project's sessions show at first. */
export const FIRST_PAGE = 5;

/** How many more "Show more" adds. */
export const NEXT_PAGE = 10;

/** Recent's key among the folds, where a project has its folder: no path, so never a project's. */
export const RECENT = "recent";

/** How many of the newest sessions Recent shows, whatever their status. */
export const RECENT_COUNT = 5;

/** The rail's projects, in order (see the file's head). */
export function railProjects(input: RailInput): RailProject[] {
	const { held } = input;
	const byFolder = Map.groupBy(input.sessions, (session) => (session.id === held?.key ? held.cwd : session.cwd));
	const names = folderNames([...byFolder.keys()]);
	const projects = [...byFolder].map(([cwd, sessions]) => {
		const latest = Math.max(...sessions.map((session) => session.modifiedAt));
		const all = ordered(sessions).map(({ session, depth }) => row(session, depth, input));
		const holdsSelected = all.findIndex((each) => each.selected);
		const holdsHeld = all.findIndex((each) => each.key === held?.key);
		const folded = input.folds[cwd] ?? true;
		// In an open project the selected session always shows: its page is reached without asking. So does the held one.
		const limit = Math.max(input.shown[cwd] ?? FIRST_PAGE, holdsSelected + 1, holdsHeld + 1);
		const project: RailProject = {
			cwd,
			name: names.get(cwd) ?? cwd,
			folded,
			rows: folded ? [] : all.slice(0, limit),
			more: folded ? 0 : Math.max(0, all.length - limit),
			mark: projectMark(all),
		};
		return { project, latest };
	});
	return projects.sort((a, b) => b.latest - a.latest).map(({ project }) => project);
}

/**
 * Recent, in a project's shape: the newest sessions of all, and every other one with a mark (working, waiting, unread,
 * failed) or held, newest first. A fork stands by itself here.
 */
export function railRecent(input: RailInput): RailProject {
	const names = folderNames([...new Set(input.sessions.map((session) => session.cwd))]);
	const rows = input.sessions
		.toSorted((a, b) => b.modifiedAt - a.modifiedAt)
		.map((session) => ({
			...row(session, 0, input),
			key: `${RECENT}:${session.id}`,
			project: names.get(session.cwd) ?? session.cwd,
		}))
		.filter((each, at) => at < RECENT_COUNT || each.mark !== "idle" || each.key === input.held?.key);
	const folded = input.folds[RECENT] ?? false;
	return { cwd: RECENT, name: messages.recent, folded, rows: folded ? [] : rows, more: 0, mark: projectMark(rows) };
}

/**
 * `project` as the last model had it where its line and rows say the same, else with its unchanged rows' objects. The
 * model is built anew with every change of any session: only so do the memoized lines nothing changed on skip.
 */
export function keptProject(project: RailProject, kept: KeptValues): RailProject {
	const { rows: built, ...line } = project;
	const rows = built.map((each) => keptRow(each, kept));
	return kept.keep(`project:${project.cwd}`, [...Object.values(line), ...rows], () => ({ ...project, rows }));
}

/** `row` as the last model had it where it says the same (see `keptProject`). */
export function keptRow(row: RailSession, kept: KeptValues): RailSession {
	return kept.keep(row.key, Object.values(row), () => row);
}

/** The mark a folded project carries for its sessions: the one that most wants the person. */
function projectMark(rows: RailSession[]): RailMark {
	for (const mark of ["failed", "waiting", "unread", "working"] as const)
		if (rows.some((each) => each.mark === mark)) return mark;
	return "idle";
}

/** A session as a row of the rail. */
export function row(session: SessionSummary, depth: number, input: RailInput): RailSession {
	const live = input.live.get(session.id);
	const status = live?.status ?? session.status;
	const selected = session.id === input.selected;
	const mark: RailMark =
		status === "working" || status === "waiting" || status === "failed"
			? status
			: input.unread.has(session.id) && !selected
				? "unread"
				: "idle";
	return {
		id: session.id,
		key: session.id,
		project: undefined,
		cwd: session.cwd,
		name: oneLine(session.name) ?? oneLine(session.firstMessage),
		file: session.file,
		at: session.modifiedAt,
		mark,
		depth,
		selected,
		fork: depth > 0,
		settle: undefined,
	};
}

/** `text` on one line; `undefined` for none or only white space. */
function oneLine(text: string | undefined): string | undefined {
	const line = text?.replace(/\s+/g, " ").trim();
	return line === undefined || line === "" ? undefined : line;
}

/**
 * A project's sessions in the order their rows stand: those that are no fork (or whose origin is elsewhere) by the
 * latest activity among them and their forks, each followed by its forks, newest first, one level deeper.
 */
function ordered(sessions: readonly SessionSummary[]): { session: SessionSummary; depth: number }[] {
	const byFile = new Map(sessions.map((session) => [session.file, session]));
	const forks = Map.groupBy(
		sessions.filter((session) => session.parentFile !== undefined && byFile.has(session.parentFile)),
		(session) => session.parentFile,
	);
	const latest = new Map<string, number>();
	const latestOf = (session: SessionSummary): number => {
		const known = latest.get(session.id);
		if (known !== undefined) return known;
		// Set before the forks are read: a file naming itself as its origin, or two naming each other, ends here.
		latest.set(session.id, session.modifiedAt);
		const at = Math.max(session.modifiedAt, ...(forks.get(session.file) ?? []).map(latestOf));
		latest.set(session.id, at);
		return at;
	};
	const rows: { session: SessionSummary; depth: number }[] = [];
	const placed = new Set<string>();
	const place = (level: readonly SessionSummary[], depth: number) => {
		for (const session of level.toSorted((a, b) => latestOf(b) - latestOf(a))) {
			if (placed.has(session.id)) continue;
			placed.add(session.id);
			rows.push({ session, depth });
			place(forks.get(session.file) ?? [], depth + 1);
		}
	};
	place(
		sessions.filter((session) => session.parentFile === undefined || !byFile.has(session.parentFile)),
		0,
	);
	// What a loop of origins left out still shows.
	place(sessions, 0);
	return rows;
}

/**
 * Each folder's name in the rail: its last path part, with as many parents before it as tell it from every other
 * folder ending the same way.
 */
export function folderNames(folders: readonly string[]): Map<string, string> {
	// Each folder's tails, shortest first, are counted once over all folders. Comparing every folder with every other
	// takes too long on each change of the rail for a person with hundreds of folders, a git worktree each.
	const tails = new Map<string, string[]>();
	const counts = new Map<string, number>();
	for (const folder of new Set(folders)) {
		const parts = folder.split("/").filter((part) => part !== "");
		const own = parts.map((_, at) => parts.slice(-at - 1).join("/"));
		tails.set(folder, own);
		for (const tail of own) counts.set(tail, (counts.get(tail) ?? 0) + 1);
	}
	const names = new Map<string, string>();
	for (const [folder, own] of tails)
		names.set(folder, own.find((tail) => counts.get(tail) === 1) ?? own.at(-1) ?? folder);
	return names;
}
