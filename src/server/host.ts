// One session's host: the child process that owns the session, and the envelopes that cross to it.

import { type ChildProcess, fork } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import type { FromHost, HostStart, ToHost } from "../protocol/host.ts";
import type { SessionMethods } from "../protocol/methods.ts";
import type { Response } from "../protocol/wire.ts";
import type { Page } from "./page.ts";

/** What a host says that concerns more than the host itself. */
export type HostMessage = Exclude<FromHost, { type: "ready" | "response" }>;

/** Who hears of a host's messages and of its end. `error` is set when it did not end on request. */
export interface HostListener {
	message(host: Host, message: HostMessage): void;
	exit(host: Host, error: string | undefined): void;
}

const tailLines = 20;
const killAfterMs = 5000;

function record(value: unknown): Record<string, unknown> | undefined {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

/** Whether a message from a child has the shape of its type; what lies deeper is the page's to read. */
function isFromHost(value: unknown): value is FromHost {
	const message = record(value);
	switch (message?.type) {
		case "ready":
			return (
				typeof message.session === "string" &&
				typeof message.cwd === "string" &&
				(message.file === undefined || typeof message.file === "string")
			);
		case "response": {
			const response = record(message.response);
			return typeof response?.id === "number" && typeof response.ok === "boolean";
		}
		case "push": {
			const push = record(message.push);
			return push?.event === "session.event" && record(push.data) !== undefined;
		}
		case "replaced":
			return typeof message.to === "string" && ["number", "undefined"].includes(typeof message.request);
		case "summary":
			return typeof record(message.summary)?.id === "string";
		case "changed":
			return typeof message.what === "string";
		case "idle":
			return true;
		default:
			return false;
	}
}

/** A running host and the pages that follow its session. */
export class Host {
	/** The session's id: known at once for a session that is opened, else when the host is ready. */
	session: string | undefined;
	file: string | undefined;
	readonly followers = new Set<Page>();
	/** The session's id once the host takes requests; rejects when the host ends before that. */
	readonly ready: Promise<string>;
	/** Whether the host takes requests yet. */
	started = false;
	/** Whether the host was told to end. */
	stopping = false;
	private readonly child: ChildProcess;
	private readonly exited: Promise<void>;
	private readonly waiting = new Map<
		number,
		{ page: Page | undefined; answer: (response: Response<keyof SessionMethods>) => void }
	>();
	private readonly tail: string[] = [];
	private nextId = 1;
	private over = false;

	constructor(entry: string, start: HostStart, cwd: string, env: NodeJS.ProcessEnv, listener: HostListener) {
		// Its own process group, so a Ctrl+C in the server's terminal reaches the server alone and hosts end in order.
		this.child = fork(entry, [], {
			cwd: existsSync(cwd) ? cwd : homedir(),
			env,
			serialization: "advanced",
			stdio: ["ignore", "ignore", "pipe", "ipc"],
			detached: true,
		});
		// The host's last words, for when it ends unexpectedly: what it said, without the frames of a stack.
		this.child.stderr?.setEncoding("utf8").on("data", (text: string) => {
			this.tail.push(...text.split("\n").filter((line) => line.trim() && !/^\s+at /.test(line)));
			this.tail.splice(0, this.tail.length - tailLines);
		});

		const ready = Promise.withResolvers<string>();
		this.ready = ready.promise;
		// Whoever waits hears of a failed start; nobody waiting is not an error.
		this.ready.catch(() => {});
		const exited = Promise.withResolvers<void>();
		this.exited = exited.promise;

		this.child.on("message", (message) => {
			if (!isFromHost(message)) return;
			if (message.type === "response") {
				this.waiting.get(message.response.id)?.answer(message.response);
				this.waiting.delete(message.response.id);
			} else if (message.type === "ready") {
				this.session = message.session;
				this.file = message.file;
				this.started = true;
				ready.resolve(message.session);
			} else listener.message(this, message);
		});

		// A host that leaves by itself without complaint was done: an extension asked it to quit.
		const ended = (failure: string | undefined) => {
			if (this.over) return;
			this.over = true;
			const error = this.stopping || failure === undefined ? undefined : this.tail.join("\n") || failure;
			ready.reject(new Error(error ?? "The session was closed."));
			for (const [id, { answer }] of this.waiting) answer({ id, ok: false, error: "The session stopped." });
			this.waiting.clear();
			exited.resolve();
			listener.exit(this, error);
		};
		this.child.once("error", (error) => ended(error.message));
		this.child.once("exit", (code, signal) =>
			ended(code === 0 ? undefined : `The session's process ended (${signal ?? `exit code ${code}`}).`),
		);
		this.send({ type: "start", start });
	}

	/** Tell the host something. A message that cannot be sent means the host is leaving; its exit says the rest. */
	send(message: ToHost): void {
		if (this.child.connected) this.child.send(message, () => {});
	}

	/** Ask the host, for `page` when one asks; the answer is the host's own, or an error when the host ends first. */
	request<M extends keyof SessionMethods>(
		method: M,
		params: SessionMethods[M]["params"],
		page?: Page,
	): Promise<Response<M>> {
		const id = this.nextId++;
		if (this.over) return Promise.resolve({ id, ok: false, error: "The session stopped." });
		return new Promise((resolve) => {
			this.waiting.set(id, { page, answer: resolve as (response: Response<keyof SessionMethods>) => void });
			this.send({ type: "request", request: { id, method, params } });
		});
	}

	/** The page whose request, not yet answered, the host numbers `request`. */
	asker(request: number): Page | undefined {
		return this.waiting.get(request)?.page;
	}

	/** Ask the host and take the result, throwing the host's words when it fails. */
	async ask<M extends keyof SessionMethods>(
		method: M,
		params: SessionMethods[M]["params"],
	): Promise<SessionMethods[M]["result"]> {
		const response = await this.request(method, params);
		if (!response.ok) throw new Error(response.error);
		return response.result;
	}

	/** End the host on purpose and wait until it is gone. */
	async stop(): Promise<void> {
		this.stopping = true;
		this.child.kill("SIGTERM");
		const timer = setTimeout(() => this.child.kill("SIGKILL"), killAfterMs);
		await this.exited;
		clearTimeout(timer);
	}
}
