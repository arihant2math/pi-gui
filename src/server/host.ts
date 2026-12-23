// One session's host as the server holds it: its process, the session it has open, and the pages that follow it.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { type HostMessage as FromProcess, type HostEnd, HostProcess } from "../host/host-process.ts";
import type { HostStart, ToHost } from "../protocol/host.ts";
import type { SessionMethods } from "../protocol/methods.ts";
import type { Response } from "../protocol/wire.ts";
import type { Page } from "./page.ts";

/** What a host says that concerns more than the host itself. */
export type HostMessage = Exclude<FromProcess, { type: "ready" | "done" }>;

/** Who hears of a host's messages and of its end. `error` is set when it did not end on request. */
export interface HostListener {
	message(host: Host, message: HostMessage): void;
	exit(host: Host, error: string | undefined): void;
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
	private readonly process: HostProcess<Page>;

	constructor(entry: string, start: HostStart, cwd: string, env: NodeJS.ProcessEnv, listener: HostListener) {
		// Its own process group, so a Ctrl+C in the server's terminal reaches the server alone and hosts end in order.
		const options = { cwd: existsSync(cwd) ? cwd : homedir(), env, detached: true };
		this.process = new HostProcess(entry, start, options, (message) => {
			if (message.type === "ready") {
				this.session = message.session;
				this.file = message.file;
				this.started = true;
			} else if (message.type !== "done") listener.message(this, message);
		});
		this.ready = this.process.ready.then(
			({ session }) => session,
			async () => {
				throw new Error(this.errorOf(await this.process.ended) ?? "The session was closed.");
			},
		);
		// Whoever waits hears of a failed start; nobody waiting is not an error.
		this.ready.catch(() => {});
		void this.process.ended.then((end) => listener.exit(this, this.errorOf(end)));
	}

	/** Why the host ended, when it did not end on request. One that leaves by itself without complaint was done. */
	private errorOf({ code, signal, lastWords }: HostEnd): string | undefined {
		if (this.stopping || code === 0) return undefined;
		return lastWords || `The session's process ended (${signal ?? `exit code ${code}`}).`;
	}

	/** Tell the host something. */
	send(message: ToHost): void {
		this.process.send(message);
	}

	/** Ask the host, for `page` when one asks; the answer is the host's own, or an error when the host ends first. */
	request<M extends keyof SessionMethods>(
		method: M,
		params: SessionMethods[M]["params"],
		page?: Page,
	): Promise<Response<M>> {
		return this.process.request(method, params, page);
	}

	/** The page whose request, not yet answered, the host numbers `request`. */
	asker(request: number): Page | undefined {
		return this.process.asker(request);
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
		this.process.kill();
		await this.process.ended;
	}
}
