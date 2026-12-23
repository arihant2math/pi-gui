// The file system as the page needs it: folders for the folder picker, files for `@`, folders worked in lately.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { fuzzyMatch } from "@earendil-works/pi-tui";
import type { ServerMethods, SessionSummary } from "../protocol/methods.ts";

type Found = ServerMethods["fs.find"]["result"][number];

const mostFound = 50;
const mostListed = 100_000;
const mostRecent = 20;

/** The folders in a folder, hidden ones last. `~` is the person's home. */
export async function listFolders(path: string): Promise<ServerMethods["fs.folders"]["result"]> {
	const folder = resolve(path === "~" || path.startsWith("~/") ? join(homedir(), path.slice(1)) : path || homedir());
	const folders: string[] = [];
	for (const entry of await readdir(folder, { withFileTypes: true })) {
		const target = entry.isSymbolicLink() ? await stat(join(folder, entry.name)).catch(() => entry) : entry;
		if (target.isDirectory()) folders.push(entry.name);
	}
	folders.sort((a, b) => Number(a.startsWith(".")) - Number(b.startsWith(".")) || a.localeCompare(b));
	const parent = dirname(folder);
	return { path: folder, parent: parent === folder ? undefined : parent, folders };
}

/** What `fd` lists under a folder, honouring `.gitignore`; nothing when there is no `fd`. */
async function listWithFd(agentDir: string, cwd: string, shallow: boolean): Promise<Found[] | undefined> {
	const managed = join(agentDir, "bin", "fd");
	const args = ["--base-directory", cwd, "--type", "f", "--type", "d", "--follow", "--hidden", "--exclude", ".git"];
	try {
		// fd only lists: matching whole paths is several times slower in fd than ranking its list here.
		const { stdout } = await promisify(execFile)(
			existsSync(managed) ? managed : "fd",
			[...args, "--max-results", String(mostListed), ...(shallow ? ["--max-depth", "2"] : [])],
			{ maxBuffer: 1 << 26 },
		);
		return stdout
			.split("\n")
			.filter(Boolean)
			.map((line) => ({ path: line.replace(/\/$/, ""), folder: line.endsWith("/") }));
	} catch (error) {
		// Only fd's absence sends the search elsewhere; an fd that fails found nothing.
		return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : [];
	}
}

/** A plain walk for a machine without `fd`: breadth first, bounded, past the folders that are never wanted. */
async function listByWalking(cwd: string): Promise<Found[]> {
	const found: Found[] = [];
	const folders = [""];
	for (const folder of folders) {
		const entries = await readdir(join(cwd, folder), { withFileTypes: true }).catch(() => []);
		for (const entry of entries) {
			if (entry.name === ".git" || entry.name === "node_modules") continue;
			if (found.length === mostListed) return found;
			const path = join(folder, entry.name);
			found.push({ path, folder: entry.isDirectory() });
			if (entry.isDirectory()) folders.push(path);
		}
	}
	return found;
}

/** Files and folders under `cwd` matching what was typed after `@`, best first, as paths from `cwd`. */
export async function findFiles(agentDir: string, cwd: string, query: string): Promise<Found[]> {
	const root = resolve(cwd);
	const wanted = query.replace(/\s+/g, "");
	// With nothing typed yet the folder's own entries are wanted, so its upper levels are enough.
	const listed = (await listWithFd(agentDir, root, wanted === "")) ?? (await listByWalking(root));
	const depth = (path: string) => path.split("/").length;
	const scored = listed.flatMap((entry) => {
		const whole = fuzzyMatch(wanted, entry.path);
		if (!whole.matches) return [];
		// A match in the name itself beats one scattered over the folders above it.
		const name = fuzzyMatch(wanted, basename(entry.path));
		return [{ entry, score: name.matches ? name.score - 100 : whole.score }];
	});
	scored.sort(
		(a, b) =>
			a.score - b.score || depth(a.entry.path) - depth(b.entry.path) || a.entry.path.localeCompare(b.entry.path),
	);
	return scored.slice(0, mostFound).map(({ entry }) => entry);
}

/** The kinds of file the page has to open: pi's own JSON files and an exported session. */
const opened = new Set([".json", ".html"]);

/**
 * Open a file with the application this machine opens its kind with. Only a document: "opening" a program, a script
 * or an application runs it, so the file is one of the kinds above, by the name it really has, and nothing else.
 */
export async function openFile(path: string): Promise<void> {
	const file = await realpath(path);
	if (!(await stat(file)).isFile() || !opened.has(extname(file).toLowerCase())) {
		throw new Error("Only .json and .html files can be opened from here.");
	}
	const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
	await promisify(execFile)(opener, [file]);
}

/** The folders of the newest sessions that still exist, newest first. */
export function recentFolders(sessions: SessionSummary[]): string[] {
	const seen = new Set<string>();
	const recent: string[] = [];
	for (const { cwd } of sessions.toSorted((a, b) => b.modifiedAt - a.modifiedAt)) {
		if (seen.has(cwd)) continue;
		seen.add(cwd);
		if (cwd && existsSync(cwd)) recent.push(cwd);
		if (recent.length === mostRecent) break;
	}
	return recent;
}
