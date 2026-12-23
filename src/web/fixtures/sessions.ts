// Session lists for fixtures: a few hand-written projects as a person's machine has them, and a generator for many.

import type { SessionSummary } from "../../protocol/methods.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A session of a fixture list; `ago` is how long ago it was active, in milliseconds. */
export function session(id: string, cwd: string, ago: number, more: Partial<SessionSummary> = {}): SessionSummary {
	const at = Date.now() - ago;
	return {
		id,
		file: `/Users/ann/.pi/agent/sessions/${id}.jsonl`,
		cwd,
		name: undefined,
		firstMessage: undefined,
		createdAt: at - HOUR,
		modifiedAt: at,
		messageCount: 12,
		parentFile: undefined,
		settledAt: undefined,
		activeAt: undefined,
		status: undefined,
		...more,
	};
}

/** A handful of projects: named and unnamed sessions, a fork, one working, one waiting, one failed. */
export function fewProjects(): SessionSummary[] {
	return [
		session("s-parser", "/Users/ann/code/webshop", 2 * 60_000, {
			name: "Fix the cart total rounding",
			status: "working",
		}),
		session("s-checkout", "/Users/ann/code/webshop", 3 * HOUR, {
			firstMessage: "why does checkout fail on an empty cart?",
		}),
		session("s-checkout-fork", "/Users/ann/code/webshop", 2 * HOUR, {
			name: "Try the guard clause instead",
			parentFile: "/Users/ann/.pi/agent/sessions/s-checkout.jsonl",
		}),
		session("s-ci", "/Users/ann/code/webshop", 2 * DAY, { name: "Speed up CI", status: "failed" }),
		session("s-readme", "/Users/ann/code/webshop", 5 * DAY, {
			firstMessage: "update the README for the new env vars",
		}),
		session("s-old-1", "/Users/ann/code/webshop", 9 * DAY, { name: "Upgrade to React 19" }),
		session("s-old-2", "/Users/ann/code/webshop", 12 * DAY, { firstMessage: "add a dark theme" }),
		session("s-notes", "/Users/ann/notes", 40 * 60_000, { name: "Weekly review", status: "waiting" }),
		session("s-notes-2", "/Users/ann/notes", 26 * HOUR, { firstMessage: "summarize my notes on the pricing call" }),
		session("s-app-a", "/Users/ann/code/app", 4 * DAY, { name: "Rename the settings module" }),
		session("s-app-b", "/Users/ann/work/app", 6 * DAY, { firstMessage: "explain how the sync queue retries" }),
		session("s-dot", "/Users/ann/.config/nvim", 30 * DAY, { firstMessage: "why is my statusline slow" }),
	];
}

/** Names that outgrow any rail. */
export function longNames(): SessionSummary[] {
	const long =
		"Investigate why the nightly export job writes duplicate rows when two workers pick up the same batch after a restart";
	return [
		session(
			"l-1",
			"/Users/ann/code/a-monorepo-with-a-long-name/packages/billing-reconciliation-service",
			5 * 60_000,
			{
				name: long,
			},
		),
		session("l-2", "/Users/ann/code/a-monorepo-with-a-long-name/packages/billing-reconciliation-service", HOUR, {
			firstMessage: `${long}\n\nHere is the log:\n2026-01-03 02:00:01 start`,
			status: "working",
		}),
		session("l-3", "/Users/ann/code/a-monorepo-with-a-long-name/packages/billing-reconciliation-service", 2 * HOUR, {
			name: "Supercalifragilisticexpialidocious_without_any_spaces_to_break_on_at_all_in_the_whole_name",
			parentFile: "/Users/ann/.pi/agent/sessions/l-2.jsonl",
		}),
		session("l-4", "/Users/ann/code/x", 3 * DAY, { name: "Short" }),
	];
}

/** About as many sessions and folders as a machine in long use has: `projects` folders, `sessions` sessions. */
export function manySessions(projects = 112, sessions = 1650): SessionSummary[] {
	const words = ["Fix", "Add", "Refactor", "Explain", "Review", "Update", "Remove", "Test", "Profile", "Document"];
	const things = [
		"the parser",
		"login",
		"the build",
		"sync",
		"the cache",
		"search",
		"the editor",
		"exports",
		"CI",
		"types",
	];
	return Array.from({ length: sessions }, (_, at) => {
		// Most work is in a few folders: the square skews the spread toward the first ones.
		const project = Math.floor((((at * 7919) % 1000) / 1000) ** 2 * projects);
		const ago = (at * 37 + project * 11) * 20 * 60_000;
		return session(`m-${at}`, `/Users/ann/code/${project % 2 === 0 ? "work" : "play"}/project-${project}`, ago, {
			name: at % 3 === 0 ? undefined : `${words[at % words.length]} ${things[(at * 3) % things.length]}`,
			firstMessage: `${words[(at + 2) % words.length]?.toLowerCase()} ${things[at % things.length]} in project ${project}`,
		});
	});
}
