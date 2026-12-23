// One run of a subagent: a host of its own, forked for one prompt.
//
// The child is this program's `main.ts` again, started as the server starts a session's host (`host-process.ts`). It
// pushes its events from the start of its run, says `done` when the run is over, and is then stopped.

import { fileURLToPath } from "node:url";
import type { SubagentStart } from "../../../protocol/host.ts";
import type { SessionMethods } from "../../../protocol/methods.ts";
import type { SessionEvent } from "../../../protocol/session.ts";
import { HostProcess } from "../../host-process.ts";

const MAIN = fileURLToPath(new URL("../../main.ts", import.meta.url));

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

/** Fork the host `start` describes, in its folder, and pass every event it pushes to `onEvent`, in order. */
export function runHost(start: SubagentStart, onEvent: (event: SessionEvent) => void): HostRun {
	let finished = false;
	let stopped = false;
	const child = new HostProcess(MAIN, start, { cwd: start.cwd }, (message) => {
		if (message.type === "push") onEvent(message.push.data);
		else if (message.type === "done") {
			finished = true;
			child.kill();
		}
	});
	return {
		async request(method, params) {
			await child.ready;
			const response = await child.request(method, { session: start.id, ...params } as never);
			if (!response.ok) throw new Error(response.error);
			return response.result as never;
		},
		stop() {
			stopped ||= !finished;
			child.kill();
		},
		ended: child.ended.then(({ code, lastWords }) => ({ finished, stopped, code, stderr: lastWords })),
	};
}
