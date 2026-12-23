// One run of a subagent: a host of its own, forked for one prompt.
//
// The child is this program's `main.ts` again, started as the server starts a session's host and spoken to in the same
// words (`protocol/host.ts`). It pushes its events from the start of its run, says `idle` when the run is over, and is
// then stopped.

import { type ChildProcess, fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { FromHost, SubagentStart, ToHost } from "../../../protocol/host.ts";
import type { SessionMethods } from "../../../protocol/methods.ts";
import type { SessionEvent } from "../../../protocol/session.ts";
import type { Response } from "../../../protocol/wire.ts";

const MAIN = fileURLToPath(new URL("../../main.ts", import.meta.url));
const KILL_AFTER = 5000;
const STDERR_TAIL = 4000;

/** How a run ended. */
export interface Ending {
	/** The child said its run was over. Otherwise it was stopped or it broke. */
	finished: boolean;
	/** `stop()` ended it. */
	stopped: boolean;
	code: number | null;
	/** The end of what it wrote to its standard error. */
	stderr: string;
}

/** A subagent's host while it runs. */
export interface HostRun {
	/** Ask the child, once it takes requests. Rejects when it ends first. */
	request<M extends keyof SessionMethods>(
		method: M,
		params: Omit<SessionMethods[M]["params"], "session">,
	): Promise<SessionMethods[M]["result"]>;
	/** End the child: SIGTERM, then SIGKILL after five seconds. */
	stop(): void;
	/** Settles when the child is gone. */
	readonly ended: Promise<Ending>;
}

/** What crossed the channel, if it is one of the messages a run reads; the rest of a host's words mean nothing here. */
function read(message: unknown): Extract<FromHost, { type: "ready" | "response" | "push" | "idle" }> | undefined {
	if (typeof message !== "object" || message === null) return undefined;
	const from = message as FromHost;
	switch (from.type) {
		case "ready":
		case "idle":
			return from;
		case "response":
			return typeof from.response?.id === "number" ? from : undefined;
		case "push":
			return typeof from.push?.data === "object" && from.push.data !== null ? from : undefined;
		default:
			return undefined;
	}
}

/** Fork the host `start` describes, in its folder, and pass every event it pushes to `onEvent`, in order. */
export function runHost(start: SubagentStart, onEvent: (event: SessionEvent) => void): HostRun {
	const child: ChildProcess = fork(MAIN, [], {
		cwd: start.cwd,
		serialization: "advanced",
		stdio: ["ignore", "ignore", "pipe", "ipc"],
	});
	const ready = Promise.withResolvers<void>();
	// Nobody may be waiting for the child to be ready; whoever does hears of its end.
	ready.promise.catch(() => {});
	const ended = Promise.withResolvers<Ending>();
	const waiting = new Map<number, (response: Response<keyof SessionMethods>) => void>();
	let nextId = 1;
	let finished = false;
	let stopped = false;
	let over = false;
	let stderr = "";
	let killer: NodeJS.Timeout | undefined;

	const send = (message: ToHost) => {
		if (child.connected) child.send(message, () => {});
	};
	const kill = () => {
		if (killer) return;
		child.kill("SIGTERM");
		killer = setTimeout(() => child.kill("SIGKILL"), KILL_AFTER);
	};
	const end = (code: number | null) => {
		if (over) return;
		over = true;
		clearTimeout(killer);
		ready.reject(new Error("The subagent has ended."));
		for (const [id, answer] of waiting) answer({ id, ok: false, error: "The subagent has ended." });
		waiting.clear();
		ended.resolve({ finished, stopped, code, stderr });
	};

	child.stderr?.setEncoding("utf8").on("data", (text: string) => {
		stderr = (stderr + text).slice(-STDERR_TAIL);
	});
	child.on("message", (raw) => {
		const message = read(raw);
		switch (message?.type) {
			case "ready":
				ready.resolve();
				break;
			case "response":
				waiting.get(message.response.id)?.(message.response);
				waiting.delete(message.response.id);
				break;
			case "push":
				if (message.push.event === "session.event") onEvent(message.push.data as SessionEvent);
				break;
			case "idle":
				finished = true;
				kill();
				break;
		}
	});
	child.once("error", (error) => {
		stderr = error.message;
		end(null);
	});
	// Its last words may still be on their way when it exits; a process it left behind may hold the pipe open for good.
	child.once("exit", (code) => setTimeout(end, 1000, code).unref());
	child.once("close", end);
	send({ type: "start", start });

	return {
		async request(method, params) {
			await ready.promise;
			if (over) throw new Error("The subagent has ended.");
			const id = nextId++;
			const response = await new Promise<Response<keyof SessionMethods>>((resolve) => {
				waiting.set(id, resolve);
				send({ type: "request", request: { id, method, params: { session: start.id, ...params } as never } });
			});
			if (!response.ok) throw new Error(response.error);
			return response.result as never;
		},
		stop() {
			stopped ||= !finished;
			kill();
		},
		ended: ended.promise,
	};
}
