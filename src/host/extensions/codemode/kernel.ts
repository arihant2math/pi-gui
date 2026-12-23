// The host side of the kernel: starts child.ts on a pty, sends it cells, serves its calls, and sorts what it prints
// into cell results, background task reports, and output that arrived after its cell finished. The pty is the
// person's view of the process, and what comes out of it goes to them alone; the protocol runs beside it on a Unix
// socket. Ported from the owner's pip/codemode/kernel.ts, where the process was a `fork()` with pipes.

import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { constants, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type IPty, spawn } from "node-pty";
import { frames } from "./frames.ts";
import type { CatalogEntry, ChildMessage, HostMessage, OutputKind, Owner, RpcMethod, TaskStatus } from "./protocol.ts";

const CHILD_PATH = fileURLToPath(new URL("./child.ts", import.meta.url));
/** A kernel's directory, in the system's temporary one: its socket and its cells. Named after the process that made it. */
const DIR_PREFIX = "pi-gui-kernel-";
/** How long a cell may overrun its timeout, or ignore an abort, before its event loop counts as blocked. */
const BLOCKED_GRACE_MS = 3_000;
const MAX_BUFFER_CHARS = 2_000_000;

export interface Image {
	type: "image";
	data: string;
	mimeType: string;
}

export type OutputItem = { type: "text"; kind: OutputKind; text: string } | Image;

export interface CellResult {
	status: "ok" | "error" | "backgrounded" | "aborted" | "killed";
	output: OutputItem[];
	/** Output of earlier cells that arrived after those cells finished. */
	lateOutput: OutputItem[];
	error?: string;
	task?: string;
}

export interface TaskReport {
	name: string;
	status: TaskStatus | "killed";
	durationMs: number;
	value?: string;
	error?: string;
	output: OutputItem[];
}

export interface KernelHooks {
	rpc(method: RpcMethod, args: unknown, owner: Owner, signal: AbortSignal): Promise<unknown>;
	onTaskDone(report: TaskReport): void;
	onStoreWrite?(key: string, value: unknown): void;
	/** The process started or ended, or a background task did. */
	onChanged?(): void;
	/** Bytes the process wrote to its terminal. */
	onOutput?(data: string): void;
	/** The person typed a line; `code` is the script to run for it. */
	onLine?(code: string): void;
	/** The process ended, and why. */
	onExit?(reason: string): void;
}

export interface RunOptions {
	timeoutMs: number;
	signal?: AbortSignal;
	/** `ALL_TOOLS` for this cell. */
	catalog?: CatalogEntry[];
	/** What `load()` sees. */
	store?: Record<string, unknown>;
	/** Called with the cell's number before it starts, so its calls can be told apart. */
	onStart?(cell: number): void;
	/** What the terminal shows as the cell starts: the script as the person reads it. A line typed there has none. */
	echo?(cell: number): string;
	/** What the person typed. Late output of earlier cells stays for the agent's next cell; its own is the terminal's alone. */
	typed?: boolean;
}

/** Output in order. Consecutive console chunks merge into one item. */
class OutputBuffer {
	items: OutputItem[] = [];
	#chars = 0;
	#full = false;
	append(kind: OutputKind, text: string) {
		if (this.#full) return;
		if (this.#chars + text.length > MAX_BUFFER_CHARS) {
			text = `${text.slice(0, MAX_BUFFER_CHARS - this.#chars)}\n[output beyond ${MAX_BUFFER_CHARS} chars dropped]\n`;
			this.#full = true;
		}
		this.#chars += text.length;
		const last = this.items.at(-1);
		if (kind === "console" && last?.type === "text" && last.kind === "console") last.text += text;
		else this.items.push({ type: "text", kind, text });
	}
	image(image: Image) {
		if (!this.#full) this.items.push(image);
	}
}

interface RunningCell {
	cell: number;
	buffer: OutputBuffer;
	done(result: Omit<CellResult, "output" | "lateOutput">): void;
}

/** A kernel process: its pty, its directory, and the way to send it a message once its socket is up. */
interface Child {
	pty: IPty;
	dir: string;
	send(message: HostMessage): void;
}

/** Whether a process with this id runs. */
function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

/** Remove the directories of kernels whose hosts are gone without having cleaned up. */
function removeStaleDirs() {
	for (const name of readdirSync(tmpdir())) {
		const pid = name.startsWith(DIR_PREFIX) ? Number(name.slice(DIR_PREFIX.length).split("-")[0]) : Number.NaN;
		if (Number.isInteger(pid) && !alive(pid)) rmSync(join(tmpdir(), name), { recursive: true, force: true });
	}
}

interface HostTask {
	buffer: OutputBuffer;
	startedAt: number;
	cell?: number;
}

export class Kernel {
	readonly #cwd: string;
	readonly #hooks: KernelHooks;
	#child?: Child;
	#size = { cols: 80, rows: 24 };
	#nextCell = 1;
	#current?: RunningCell;
	#late = new OutputBuffer();
	/** The cells that ran lines the person typed. */
	#typed = new Set<number>();
	#tasks = new Map<string, HostTask>();
	#cellTasks = new Map<number, string>();
	#rpcs = new Map<number, { owner: Owner; controller: AbortController }>();
	#queue: Promise<unknown> = Promise.resolve();

	constructor({ cwd, hooks }: { cwd: string; hooks: KernelHooks }) {
		this.#cwd = cwd;
		this.#hooks = hooks;
	}

	get alive(): boolean {
		return this.#child !== undefined;
	}

	/** The background tasks still running, oldest first. */
	get tasks(): { name: string; startedAt: number }[] {
		return [...this.#tasks].map(([name, { startedAt }]) => ({ name, startedAt }));
	}

	/** The running background task `owner` belongs to, if any. */
	taskOf(owner: Owner): string | undefined {
		const name =
			owner.kind === "task" ? owner.name : owner.kind === "cell" ? this.#cellTasks.get(owner.cell) : undefined;
		return name !== undefined && this.#tasks.has(name) ? name : undefined;
	}

	/** Abort a running task's signal, as `cancel(name)` does in a script. */
	cancel(name: string): boolean {
		if (!this.#tasks.has(name)) return false;
		this.#send({ t: "cancel", name });
		return true;
	}

	/** Runs `code` as the next cell. Cells run one at a time, in call order. */
	run(code: string, options: RunOptions): Promise<CellResult> {
		const result = this.#queue.then(() => this.#run(code, options));
		this.#queue = result.catch(() => {});
		return result;
	}

	/**
	 * Kill the process, and with it every global and background task. It is gone from here on: its running cell and
	 * its tasks end now, what it still writes is dropped, and the next cell starts another.
	 */
	kill(reason: string) {
		const child = this.#child;
		if (!child) return;
		// The group the pty's process leads, so that what it started ends with it, even if it ignores the hangup.
		try {
			process.kill(-child.pty.pid, "SIGKILL");
		} catch {
			// Nothing of it is left: it ended, and its exit is yet to be noticed.
		}
		// Now, not when the exit is noticed: the host may be on its way out itself.
		rmSync(child.dir, { recursive: true, force: true });
		this.#onExit(child, reason);
	}

	/** What the person typed into the terminal. It starts the process when none runs, as a script would. */
	write(data: string) {
		const { pty } = this.#start();
		// The terminal would interrupt every process on it, among them what a background task runs. The kernel alone
		// is signalled, which stops its script in the foreground, and the line being typed goes (Ctrl+U) as it would.
		if (data.includes("\x03")) pty.kill("SIGINT");
		pty.write(data.replaceAll("\x03", "\x15"));
	}

	/** The size of the terminal the person watches. */
	resize(cols: number, rows: number) {
		this.#size = { cols, rows };
		this.#child?.pty.resize(cols, rows);
	}

	/** The running process, started when there is none. */
	#start(): Child {
		if (this.#child) return this.#child;
		removeStaleDirs();
		// Resolved, since Node names a module by its real path and the kernel tells its cells by their directory.
		const dir = realpathSync(mkdtempSync(join(tmpdir(), `${DIR_PREFIX}${process.pid}-`)));
		const socketPath = join(dir, "socket");
		const server = createServer().listen(socketPath);
		const pty = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", CHILD_PATH, dir, socketPath], {
			name: "xterm-256color",
			cwd: this.#cwd,
			// A program that pages its output when it has a terminal (git) would wait for a key nobody presses.
			env: { ...process.env, PAGER: "cat", GIT_PAGER: "cat" },
			...this.#size,
		});
		// Until the process has connected, what is sent to it waits.
		let post: ((message: HostMessage) => void) | undefined;
		const waiting: HostMessage[] = [];
		const child: Child = { pty, dir, send: (message) => (post ? post(message) : waiting.push(message)) };
		server.once("connection", (socket) => {
			server.close();
			// A write to a process that just died fails; its exit says what happened.
			socket.on("error", () => {});
			post = frames<ChildMessage, HostMessage>(socket, (message) => this.#handle(child, message));
			for (const message of waiting.splice(0)) post(message);
		});
		pty.onData((data) => child === this.#child && this.#hooks.onOutput?.(data));
		pty.onExit(({ exitCode, signal }) => {
			server.close();
			rmSync(dir, { recursive: true, force: true });
			const name = Object.entries(constants.signals).find(([, number]) => number === signal)?.[0];
			// A process that never spoke never ran the kernel: Node is missing, or could not load it.
			const how = !post
				? `could not start (exit code ${exitCode})`
				: name
					? `was killed by ${name}`
					: `exited with code ${exitCode}`;
			this.#onExit(child, `Kernel ${how}`);
		});
		this.#child = child;
		this.#hooks.onChanged?.();
		return child;
	}

	#send(message: HostMessage) {
		this.#child?.send(message);
	}

	async #run(code: string, options: RunOptions): Promise<CellResult> {
		const { timeoutMs, signal } = options;
		if (signal?.aborted) throw new Error("Cancelled");
		const child = this.#start();
		const cell = this.#nextCell++;
		if (options.typed) this.#typed.add(cell);
		options.onStart?.(cell);
		const file = join(child.dir, `cell${cell}-${randomUUID()}.ts`);
		writeFileSync(file, code);

		let watchdog: NodeJS.Timeout | undefined;
		let overrun: NodeJS.Timeout | undefined;
		const block = (why: string) => {
			watchdog = setTimeout(() => this.kill(why), BLOCKED_GRACE_MS);
		};
		const onAbort = () => {
			this.#send({ t: "abort", cell });
			this.#abortRpcs((owner) => owner.kind === "cell" && owner.cell === cell);
			clearTimeout(watchdog);
			block("The script ignored an abort, so its event loop is probably blocked by synchronous code");
		};

		try {
			return await new Promise<CellResult>((resolve) => {
				const buffer = new OutputBuffer();
				this.#current = {
					cell,
					buffer,
					done: (result) => {
						const lateOutput = options.typed ? [] : this.#late.items;
						if (!options.typed) this.#late = new OutputBuffer();
						resolve({ ...result, output: buffer.items, lateOutput });
					},
				};
				overrun = setTimeout(() => {
					if (this.#current?.cell === cell)
						block(
							`The script did not yield within ${timeoutMs / 1000}s, so its event loop is probably blocked by synchronous code`,
						);
				}, timeoutMs);
				signal?.addEventListener("abort", onAbort, { once: true });
				const echo = options.echo?.(cell);
				this.#send({
					t: "run",
					cell,
					file,
					...(echo === undefined ? {} : { echo }),
					timeoutMs,
					catalog: options.catalog ?? [],
					store: options.store ?? {},
				});
			});
		} finally {
			clearTimeout(watchdog);
			clearTimeout(overrun);
			signal?.removeEventListener("abort", onAbort);
			if (this.#current?.cell === cell) this.#current = undefined;
		}
	}

	/**
	 * Where output of `owner` goes: its running cell, its task, or the late buffer. Nowhere once a typed line's cell
	 * is over: what that prints is the terminal's alone.
	 */
	#route(owner: Owner): OutputBuffer | undefined {
		if (owner.kind === "task") return this.#tasks.get(owner.name)?.buffer ?? this.#late;
		if (owner.kind === "cell") {
			const task = this.#cellTasks.get(owner.cell);
			if (task !== undefined) return this.#tasks.get(task)?.buffer ?? this.#late;
			if (this.#current?.cell === owner.cell) return this.#current.buffer;
			return this.#typed.has(owner.cell) ? undefined : this.#late;
		}
		return this.#current?.buffer ?? this.#late;
	}

	#abortRpcs(matches: (owner: Owner) => boolean) {
		for (const { owner, controller } of this.#rpcs.values()) if (matches(owner)) controller.abort();
	}

	#handle(child: Child, message: ChildMessage) {
		if (child !== this.#child) return;
		switch (message.t) {
			case "out":
				this.#route(message.owner)?.append(message.kind, message.text);
				break;
			case "image":
				this.#route(message.owner)?.image({ type: "image", data: message.data, mimeType: message.mimeType });
				break;
			case "store":
				this.#hooks.onStoreWrite?.(message.key, message.value);
				break;
			case "line":
				this.#hooks.onLine?.(message.code);
				break;
			case "cellDone": {
				if (message.task !== undefined) this.#cellTasks.set(message.cell, message.task);
				// An abort the person asked for in the terminal is news here: the calls the cell waits on stop too.
				if (message.status === "aborted")
					this.#abortRpcs((owner) => owner.kind === "cell" && owner.cell === message.cell);
				const current = this.#current;
				if (current?.cell !== message.cell) break;
				// Output the cell printed before it was backgrounded stays with this result.
				this.#current = undefined;
				current.done({
					status: message.status,
					...(message.error ? { error: message.error } : {}),
					...(message.task ? { task: message.task } : {}),
				});
				break;
			}
			case "taskStart":
				this.#tasks.set(message.name, {
					buffer: new OutputBuffer(),
					startedAt: Date.now(),
					...(message.cell === undefined ? {} : { cell: message.cell }),
				});
				if (message.cell !== undefined) this.#cellTasks.set(message.cell, message.name);
				this.#hooks.onChanged?.();
				break;
			case "taskDone": {
				const task = this.#tasks.get(message.name);
				this.#tasks.delete(message.name);
				if (message.status === "cancelled") {
					this.#abortRpcs(
						(owner) =>
							(owner.kind === "task" && owner.name === message.name) ||
							(owner.kind === "cell" && owner.cell === task?.cell),
					);
				}
				if (task?.cell !== undefined) this.#cellTasks.delete(task.cell);
				this.#hooks.onChanged?.();
				this.#hooks.onTaskDone({
					name: message.name,
					status: message.status,
					durationMs: message.durationMs,
					...(message.value === undefined ? {} : { value: message.value }),
					...(message.error === undefined ? {} : { error: message.error }),
					output: task?.buffer.items ?? [],
				});
				break;
			}
			case "rpc": {
				const controller = new AbortController();
				this.#rpcs.set(message.id, { owner: message.owner, controller });
				Promise.resolve()
					.then(() => this.#hooks.rpc(message.method, message.args, message.owner, controller.signal))
					// A value that cannot be sent, a function for one, fails the call like any other error.
					.then(
						(value) => child === this.#child && child.send({ t: "rpcResult", id: message.id, ok: true, value }),
					)
					.catch(
						(error: unknown) =>
							child === this.#child &&
							child.send({
								t: "rpcResult",
								id: message.id,
								ok: false,
								error: error instanceof Error ? error.message : String(error),
							}),
					)
					.finally(() => this.#rpcs.delete(message.id));
				break;
			}
		}
	}

	#onExit(child: Child, reason: string) {
		if (child !== this.#child) return;
		this.#child = undefined;
		this.#abortRpcs(() => true);
		const lost = `${reason}; every global was reset`;
		const current = this.#current;
		this.#current = undefined;
		current?.done({ status: "killed", error: lost });
		// A killed cell's result already says so; tasks that die outside a cell are reported like finished ones.
		for (const [name, task] of this.#tasks) {
			this.#hooks.onTaskDone({
				name,
				status: "killed",
				durationMs: Date.now() - task.startedAt,
				error: lost,
				output: task.buffer.items,
			});
		}
		this.#tasks.clear();
		this.#cellTasks.clear();
		this.#typed.clear();
		this.#hooks.onExit?.(reason);
		this.#hooks.onChanged?.();
	}
}
