// From Pi Roam (plugins/git/git-run.ts): the program is started here, on this machine, and a failure is an error whose
// words the person reads.
//
// Git as the Changes pane runs it: the program itself (no shell), in a repository whose configuration is untrusted.
// No optional locks (the agent's own git never waits on a review), no prompts, no pager, no system configuration, no
// fsmonitor, literal pathspecs, and every clean, smudge and process filter the configuration names turned off, so
// reading a diff runs no program of the repository's choosing. Stdout is kept to a bound: past it the command is
// stopped and its output answered cut.

import { spawn } from "node:child_process";

/** What a git command answered: its exit code, its stdout (cut at the bound: `cut`), its stderr's start. */
export interface GitOutput {
	readonly exitCode: number;
	readonly stdout: string;
	readonly stderr: string;
	readonly cut: boolean;
}

/** How long a command may run. */
const GIT_TIMEOUT_MS = 15_000;

/** The stderr a failure's words keep. */
const STDERR_MAX = 4 * 1024;

/** The environment every command runs with: nothing waits on a person, nothing reads the system's configuration. */
const GIT_ENV = {
	GIT_OPTIONAL_LOCKS: "0",
	GIT_NO_LAZY_FETCH: "1",
	GIT_TERMINAL_PROMPT: "0",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_PAGER: "cat",
	LC_ALL: "C",
};

/** The options every command runs with (see the file's head). */
const HARDENED = [
	"--no-optional-locks",
	"--literal-pathspecs",
	"-c",
	"core.fsmonitor=false",
	"-c",
	"core.quotepath=off",
	"-c",
	"core.pager=cat",
	"-c",
	"diff.external=",
	"-c",
	"diff.noprefix=false",
	"-c",
	"diff.mnemonicprefix=false",
	"-c",
	"color.ui=false",
];

/** A repository's git: its commands run in `cwd`, each with the filter overrides read once for it. */
export class Git {
	readonly #cwd: string;
	#filters: Promise<readonly string[]> | undefined;

	constructor(cwd: string) {
		this.#cwd = cwd;
	}

	/** Runs `git <args>` hardened, its stdout kept to `limit` bytes. */
	async run(args: readonly string[], limit: number): Promise<GitOutput> {
		return capture(this.#cwd, [...HARDENED, ...(await this.#filterOverrides()), ...args], limit);
	}

	/** As `run`, failing in the command's words unless it exits 0. */
	async must(args: readonly string[], limit: number): Promise<GitOutput> {
		const out = await this.run(args, limit);
		if (out.exitCode !== 0) throw failed(out.stderr.trim().split("\n")[0] ?? "");
		return out;
	}

	/**
	 * The overrides that turn off every filter driver the configuration names: a clean or process filter runs on a
	 * stat-dirty file during status and diff. Read once per repository object (one call's lifetime).
	 */
	#filterOverrides(): Promise<readonly string[]> {
		this.#filters ??= capture(
			this.#cwd,
			[...HARDENED, "config", "--name-only", "--get-regexp", "^filter\\."],
			64 * 1024,
		).then((out) => {
			const drivers = new Set<string>();
			for (const line of out.stdout.split("\n")) {
				const name = /^filter\.(.+)\.[^.]+$/.exec(line.trim())?.[1];
				if (name !== undefined) drivers.add(name);
			}
			return [...drivers].flatMap((name) => [
				"-c",
				`filter.${name}.clean=`,
				"-c",
				`filter.${name}.smudge=`,
				"-c",
				`filter.${name}.process=`,
				"-c",
				`filter.${name}.required=false`,
			]);
		});
		return this.#filters;
	}
}

/** What a command that didn't answer fails with, for the person to read. */
export function failed(words: string): Error {
	return new Error(`Git failed: ${words}`);
}

/** Runs `git <args>` in `cwd` and answers what it wrote, its stdout stopped at `limit` bytes. */
function capture(cwd: string, args: readonly string[], limit: number): Promise<GitOutput> {
	return new Promise((resolve, reject) => {
		const child = spawn("git", args, { cwd, env: { ...process.env, ...GIT_ENV }, stdio: ["ignore", "pipe", "pipe"] });
		const chunks: Buffer[] = [];
		let size = 0;
		let stderr = "";
		let cut = false;
		let late = false;
		const timer = setTimeout(() => {
			late = true;
			child.kill();
		}, GIT_TIMEOUT_MS);
		child.stdout.on("data", (chunk: Buffer) => {
			if (cut) return;
			chunks.push(chunk);
			size += chunk.length;
			if (size > limit) {
				cut = true;
				child.kill();
			}
		});
		child.stderr.setEncoding("utf8").on("data", (text: string) => {
			if (stderr.length < STDERR_MAX) stderr += text;
		});
		child.on("error", (error: NodeJS.ErrnoException) => {
			clearTimeout(timer);
			reject(failed(error.code === "ENOENT" ? "git isn't installed on this machine." : error.message));
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			if (late && !cut) return reject(failed("it took too long."));
			const stdout = Buffer.concat(chunks).subarray(0, limit).toString("utf8");
			resolve({ exitCode: cut ? 0 : (code ?? 1), stdout, stderr: stderr.slice(0, STDERR_MAX), cut });
		});
	});
}
