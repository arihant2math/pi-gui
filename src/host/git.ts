// The git branch of a folder, kept current by watching the repository's HEAD.

import { type FSWatcher, readFileSync, statSync, watch } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** The HEAD file of the repository `cwd` is in, if it is in one. */
function findHead(cwd: string): string | undefined {
	for (let dir = resolve(cwd); ; dir = dirname(dir)) {
		const git = join(dir, ".git");
		const stat = statSync(git, { throwIfNoEntry: false });
		if (stat?.isDirectory()) return join(git, "HEAD");
		// A worktree or submodule keeps a file that points at its real directory.
		if (stat?.isFile()) {
			const pointer = readFileSync(git, "utf8").match(/^gitdir: (.+)$/m);
			return pointer ? join(resolve(dir, pointer[1].trim()), "HEAD") : undefined;
		}
		if (dirname(dir) === dir) return undefined;
	}
}

function readBranch(head: string): string | undefined {
	try {
		const ref = readFileSync(head, "utf8").trim();
		return ref.startsWith("ref: refs/heads/") ? ref.slice("ref: refs/heads/".length) : "detached";
	} catch {
		return undefined;
	}
}

/** Report the branch of `cwd` now and whenever it changes; the result stops the watching. */
export function watchBranch(cwd: string, report: (branch: string | undefined) => void): () => void {
	const head = findHead(cwd);
	if (!head) {
		report(undefined);
		return () => {};
	}
	report(readBranch(head));
	let watcher: FSWatcher | undefined;
	try {
		// git replaces HEAD by renaming a new file over it, so the directory is watched, not the file.
		watcher = watch(dirname(head), (_event, name) => {
			if (name === "HEAD") report(readBranch(head));
		});
	} catch {
		// The branch then stays as it was read.
	}
	return () => watcher?.close();
}
