// A host as whoever started it holds it: the forked process, the requests put to it, and its end. The server starts
// one per open session and a host starts one per run of a subagent; both speak `protocol/host.ts` with it.

import { type ChildProcess, fork } from "node:child_process";
import type { FromHost, HostStart, ToHost } from "../protocol/host.ts";
import type { SessionMethods } from "../protocol/methods.ts";
import type { Response } from "../protocol/wire.ts";

const KILL_AFTER = 5000;
const LAST_LINES = 20;

/** What a host says besides its answers to requests. */
export type HostMessage = Exclude<FromHost, { type: "response" }>;

/** How a host's process ended. */
export interface HostEnd {
	code: number | null;
	signal: NodeJS.Signals | null;
	/** What it last wrote to its standard error, without the frames of a stack; why it could not start, if it could not. */
	lastWords: string;
}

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
		case "ask":
			return typeof message.id === "number" && typeof message.method === "string";
		case "replaced":
			return typeof message.to === "string" && ["number", "undefined"].includes(typeof message.request);
		case "summary":
			return typeof record(message.summary)?.id === "string";
		case "changed":
			return typeof message.what === "string";
		case "idle":
		case "done":
			return true;
		default:
			return false;
	}
}

/** One host process. `Asker` is whoever a request is put for, where its starter keeps track of that. */
export class HostProcess<Asker = never> {
	/** The host's `ready`, once it takes requests; rejects when the process ends before that. */
	readonly ready: Promise<Extract<FromHost, { type: "ready" }>>;
	/** Settles when the process is gone. */
	readonly ended: Promise<HostEnd>;
	private readonly child: ChildProcess;
	private readonly waiting = new Map<
		number,
		{ asker: Asker | undefined; answer: (response: Response<keyof SessionMethods>) => void }
	>();
	private nextId = 1;
	private over = false;
	private killer: NodeJS.Timeout | undefined;

	/** Fork `entry` and send it `start`. `onMessage` hears everything it says but its answers, in order. */
	constructor(
		entry: string,
		start: HostStart,
		options: { cwd: string; env?: NodeJS.ProcessEnv; detached?: boolean },
		onMessage: (message: HostMessage) => void,
	) {
		this.child = fork(entry, [], {
			...options,
			serialization: "advanced",
			stdio: ["ignore", "ignore", "pipe", "ipc"],
		});
		const lines: string[] = [];
		this.child.stderr?.setEncoding("utf8").on("data", (text: string) => {
			lines.push(...text.split("\n").filter((line) => line.trim() && !/^\s+at /.test(line)));
			lines.splice(0, lines.length - LAST_LINES);
		});

		const ready = Promise.withResolvers<Extract<FromHost, { type: "ready" }>>();
		this.ready = ready.promise;
		// Whoever waits hears of a failed start; nobody waiting is not an error.
		this.ready.catch(() => {});
		const ended = Promise.withResolvers<HostEnd>();
		this.ended = ended.promise;

		this.child.on("message", (message) => {
			if (!isFromHost(message)) return;
			if (message.type === "response") {
				this.waiting.get(message.response.id)?.answer(message.response);
				this.waiting.delete(message.response.id);
				return;
			}
			if (message.type === "ready") ready.resolve(message);
			onMessage(message);
		});

		const end = (code: number | null, signal: NodeJS.Signals | null, failure?: string) => {
			if (this.over) return;
			this.over = true;
			clearTimeout(this.killer);
			ready.reject(new Error("The session stopped."));
			for (const [id, { answer }] of this.waiting) answer({ id, ok: false, error: "The session stopped." });
			this.waiting.clear();
			ended.resolve({ code, signal, lastWords: failure ?? lines.join("\n") });
		};
		this.child.once("error", (error) => end(null, null, error.message));
		// Its last words may still be on their way when it exits; a process it left behind may hold the pipe open for good.
		this.child.once("exit", (code, signal) => setTimeout(end, 1000, code, signal).unref());
		this.child.once("close", end);
		this.send({ type: "start", start });
	}

	/** Tell the host something. A message that cannot be sent means the host is leaving; its end says the rest. */
	send(message: ToHost): void {
		if (this.child.connected) this.child.send(message, () => {});
	}

	/** Ask the host, for `asker`; the answer is the host's own, or an error when the host ends first. */
	request<M extends keyof SessionMethods>(
		method: M,
		params: SessionMethods[M]["params"],
		asker?: Asker,
	): Promise<Response<M>> {
		const id = this.nextId++;
		if (this.over) return Promise.resolve({ id, ok: false, error: "The session stopped." });
		return new Promise((resolve) => {
			this.waiting.set(id, { asker, answer: resolve as (response: Response<keyof SessionMethods>) => void });
			this.send({ type: "request", request: { id, method, params } });
		});
	}

	/** For whom the request the host numbers `request` was put, while it is not answered. */
	asker(request: number): Asker | undefined {
		return this.waiting.get(request)?.asker;
	}

	/** End the process: asked to at first, killed after five seconds. */
	kill(): void {
		if (this.over || this.killer) return;
		this.child.kill("SIGTERM");
		this.killer = setTimeout(() => this.child.kill("SIGKILL"), KILL_AFTER);
	}
}
