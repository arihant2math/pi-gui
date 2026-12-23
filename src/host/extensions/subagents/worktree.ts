// Worktree isolation: an agent may run in a git worktree of its own, which is removed again if the agent left it as
// it found it. From pip/subagents/index.ts.

import { execFile } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** A worktree made for an agent, and the commit it started at. */
export interface Worktree {
	path: string;
	repo: string;
	head: string;
}

async function git(dir: string, ...args: string[]): Promise<string> {
	return (await run("git", ["-C", dir, ...args])).stdout.trim();
}

/** Make a detached worktree of the repository around `cwd`; answers it and the folder in it that `cwd` is. */
export async function createWorktree(cwd: string): Promise<{ worktree: Worktree; cwd: string }> {
	const repo = await git(cwd, "rev-parse", "--show-toplevel");
	const head = await git(repo, "rev-parse", "HEAD");
	const path = join(tmpdir(), "pi-worktrees", `wt${Date.now().toString(36)}`);
	mkdirSync(dirname(path), { recursive: true });
	await git(repo, "worktree", "add", "--detach", path, "HEAD");
	// git names the repository by its real path, so the folder's place in it is counted from its real path too.
	return { worktree: { path, repo, head }, cwd: join(path, relative(repo, realpathSync(cwd))) };
}

/** Remove an unchanged worktree; otherwise say, for the model, where the changes are. */
export async function settleWorktree({ path, repo, head }: Worktree): Promise<string> {
	try {
		const status = await git(path, "status", "--porcelain");
		const now = await git(path, "rev-parse", "HEAD");
		if (!status && now === head) {
			await git(repo, "worktree", "remove", "--force", path);
			return "";
		}
		const commits = now !== head ? `, new commits up to ${now.slice(0, 8)}` : "";
		const changes = status ? ", uncommitted changes" : "";
		return `The agent's changes are in git worktree ${path} (detached HEAD${commits}${changes}). Review and bring them over, then run: git -C ${repo} worktree remove --force ${path}`;
	} catch (error) {
		return `Worktree ${path}: ${error instanceof Error ? error.message : error}`;
	}
}
