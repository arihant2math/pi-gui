// The hosts of the open sessions: at most one per session file, started when a page opens the session, stopped when
// the host says it has nothing left to do. Pages follow a session through its host.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { readSnapshot } from "../host/snapshot.ts";
import type { ForkStart, HostAnswer, HostAsks, HostStart } from "../protocol/host.ts";
import type { Events, SessionMethods } from "../protocol/methods.ts";
import type { SessionSnapshot } from "../protocol/session.ts";
import type { Push, Request, Response } from "../protocol/wire.ts";
import { Host, type HostMessage } from "./host.ts";
import { type Page, push } from "./page.ts";
import { readHeader } from "./session-file.ts";
import type { SessionIndex } from "./session-index.ts";

type Changed = Events["global.changed"]["what"];

/** One handler per thing a host asks the server. `session` is the one the asking host has open. */
export type HostHandlers = {
	[M in keyof HostAsks]: (params: HostAsks[M]["params"], session: string) => HostAsks[M]["result"];
};

/** Every running host. */
export class Hosts {
	private readonly entry: string;
	private readonly env: NodeJS.ProcessEnv;
	private readonly index: SessionIndex;
	private readonly changedByHost: (what: Changed, host: Host) => void;
	private readonly toAll: (message: Push) => void;
	private readonly asked: HostHandlers;
	private readonly hosts = new Set<Host>();
	/** The pages that show a session whose host is gone, by the session's id: its next host takes them back. */
	private readonly left = new Map<string, Set<Page>>();

	/**
	 * `entry` is the host's program, `env` what it starts with; `changedByHost` hears of pi's state a host changed,
	 * `toAll` sends every page a message, and `asked` answers what a host asks.
	 */
	constructor(
		entry: string,
		env: NodeJS.ProcessEnv,
		index: SessionIndex,
		changedByHost: (what: Changed, host: Host) => void,
		toAll: (message: Push) => void,
		asked: HostHandlers,
	) {
		this.entry = entry;
		this.env = env;
		this.index = index;
		this.changedByHost = changedByHost;
		this.toAll = toAll;
		this.asked = asked;
	}

	/** The host that has a session open. */
	find(session: string): Host | undefined {
		for (const host of this.hosts) if (host.session === session) return host;
		return undefined;
	}

	/** Open a session for a page. A running host answers its snapshot; else the file's, and the host's follows. */
	async open(page: Page, session: string): Promise<SessionSnapshot> {
		const row = this.index.get(session);
		let host = this.find(session) ?? (row && [...this.hosts].find((host) => host.file === row.file));
		if (host?.stopping) {
			// Its file has one writer: the host on its way out goes first, then the session opens afresh.
			await host.stop();
			return this.open(page, session);
		}
		if (host?.started) {
			this.follow(host, page);
			return host.ask("session.snapshot", { session: host.session ?? session });
		}
		if (!row) throw new Error("That session isn't here any more.");
		if (!host) {
			const started = this.start({ kind: "open", file: row.file }, row.cwd);
			started.session = session;
			started.file = row.file;
			started.ready.then(
				() => this.pushSnapshot(started),
				() => {},
			);
			host = started;
		}
		this.follow(host, page);
		return readSnapshot(row.file);
	}

	/** Start a session in a folder and follow it. */
	async create(page: Page, start: Extract<HostStart, { kind: "new" }>): Promise<SessionSnapshot> {
		const host = this.start(start, start.cwd);
		this.follow(host, page);
		return host.ask("session.snapshot", { session: await this.ready(host) });
	}

	/**
	 * Bring a session file from elsewhere into pi's sessions. One whose session is here already is left out: pi would
	 * copy it under the same id, and the older copy could open in the session's place. Without `cwd`, one whose own
	 * folder isn't here is left out too.
	 */
	async import(
		path: string,
		cwd: string | undefined,
	): Promise<{ session: string; imported: boolean } | { folderGone: string }> {
		const header = readHeader(path)?.info;
		if (header) {
			const host = this.find(header.id);
			// It may still be on its way in, from another page.
			if (host) return { session: await host.ready, imported: false };
			const row = this.index.get(header.id);
			if (row && existsSync(row.file)) return { session: header.id, imported: false };
		}
		if (cwd === undefined && header?.cwd && !existsSync(header.cwd)) return { folderGone: header.cwd };
		const host = this.start({ kind: "import", path, cwd }, cwd ?? header?.cwd ?? homedir());
		// Known from the start, so that a second import, or a page that sees its row early, finds this host.
		host.session = header?.id;
		host.ready.then(
			() => this.pushSnapshot(host),
			() => {},
		);
		return { session: await this.ready(host), imported: true };
	}

	/** Stop following a session for a page. */
	close(page: Page, session: string): void {
		const host = this.find(session);
		if (host) this.unfollow(host, page);
		this.left.get(session)?.delete(page);
	}

	/** A page is gone: it follows nothing any more. */
	drop(page: Page): void {
		for (const host of this.hosts) this.unfollow(host, page);
		for (const pages of this.left.values()) pages.delete(page);
	}

	/** Pass a page's `session.*` request to the session's host and its answer back, both as they are. */
	async relay(request: Request<keyof SessionMethods>, page: Page): Promise<Response> {
		const session = (request.params as { session?: unknown } | null)?.session;
		const host = typeof session === "string" ? this.find(session) : undefined;
		if (!host) return { id: request.id, ok: false, error: "That session isn't open." };
		try {
			await host.ready;
		} catch (error) {
			return { id: request.id, ok: false, error: (error as Error).message };
		}
		const response = await host.request(request.method, request.params, page);
		if (response.ok && request.method === "session.fork") {
			const { start, ...forked } = response.result as SessionMethods["session.fork"]["result"];
			if (start) return this.fork(request.id, start, forked);
		}
		return { ...response, id: request.id };
	}

	/** Start the session a fork makes, beside the one it was made from, and answer the request for it. */
	private async fork(
		id: number,
		start: ForkStart,
		forked: SessionMethods["session.fork"]["result"],
	): Promise<Response<"session.fork">> {
		try {
			return { id, ok: true, result: { ...forked, session: await this.ready(this.start(start, start.cwd)) } };
		} catch (error) {
			return { id, ok: false, error: (error as Error).message };
		}
	}

	/** Tell every host but the one that caused it that pi's shared state changed. One still starting reads it anyway. */
	changed(what: Changed, except?: Host): void {
		for (const host of this.hosts) if (host !== except && host.started) host.send({ type: "changed", what });
	}

	/** Stop a session's host, if it has one, and wait until it is gone. */
	async stop(session: string): Promise<void> {
		await this.find(session)?.stop();
	}

	/** Stop every host. */
	async stopAll(): Promise<void> {
		await Promise.all([...this.hosts].map((host) => host.stop()));
	}

	private start(start: HostStart, cwd: string): Host {
		const host = new Host(this.entry, start, cwd, this.env, {
			message: (host, message) => this.message(host, message),
			exit: (host, error) => {
				this.hosts.delete(host);
				if (host.session === undefined) return;
				this.index.forget(host.session);
				this.tell(host, push("session.closed", { error }, host.session));
				if (host.followers.size > 0)
					this.left.set(host.session, new Set([...(this.left.get(host.session) ?? []), ...host.followers]));
			},
		});
		this.hosts.add(host);
		// Nobody follows it yet. `follow` says so when that changes, and an imported session may wait long for it.
		host.send({ type: "watched", watched: false });
		return host;
	}

	/** The id of a session a host made. One a second host turns out to hold too stays with the first. */
	private async ready(host: Host): Promise<string> {
		const session = await host.ready;
		if ([...this.hosts].some((other) => other !== host && other.session === session)) {
			await host.stop();
			throw new Error("That session is already open.");
		}
		return session;
	}

	private message(host: Host, message: HostMessage): void {
		switch (message.type) {
			case "push":
				// What an agent tells the person is for every page, whichever session it shows.
				if (message.push.data.type === "notification") this.toAll(message.push);
				else this.tell(host, message.push);
				break;
			case "ask":
				host.send({ type: "answer", answer: this.answer(host, message) });
				break;
			case "replaced": {
				const from = host.session;
				const asker = message.request === undefined ? undefined : host.asker(message.request);
				// The page that asked for the new session goes on to it. The others keep the one they show, which is
				// opened for them anew. When no page asked (an extension switched by itself), all of them go along.
				const staying = asker && from !== undefined ? [...host.followers].filter((page) => page !== asker) : [];
				for (const page of staying) host.followers.delete(page);
				this.tell(host, push("session.replaced", { to: message.to }, from));
				if (from !== undefined) this.index.forget(from);
				host.session = message.to;
				host.file = undefined;
				for (const page of staying) void this.reopen(page, from as string);
				break;
			}
			case "summary":
				if (message.summary.id === host.session && typeof message.summary.file === "string") {
					host.file = message.summary.file;
				}
				this.index.merge(message.summary);
				break;
			case "changed":
				this.changedByHost(message.what, host);
				break;
			case "idle":
				// A page may have come back while the host's word was on its way.
				if (host.followers.size === 0) void host.stop();
				break;
		}
	}

	/** Answer what a host asks, for the session it has open: a host asks nothing before it has one. */
	private answer(host: Host, { id, method, params }: Extract<HostMessage, { type: "ask" }>): HostAnswer {
		try {
			const handle = this.asked[method] as (params: unknown, session: string) => HostAsks[keyof HostAsks]["result"];
			return { id, ok: true, result: handle(params, host.session as string) };
		} catch (error) {
			return { id, ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	}

	/** Open a session again for a page that shows it and whose host went on to another; gone, the page is told so. */
	private async reopen(page: Page, session: string): Promise<void> {
		await this.open(page, session).catch(() => page.send(push("session.closed", { error: undefined }, session)));
	}

	/**
	 * Send the live snapshot to the pages that followed the host before it was ready, and to those that still show the
	 * session from when an earlier host had it: they follow this one from here on.
	 */
	private async pushSnapshot(host: Host): Promise<void> {
		if (host.session !== undefined) {
			for (const page of this.left.get(host.session) ?? []) this.follow(host, page);
			this.left.delete(host.session);
		}
		if (host.followers.size === 0) return;
		const response = await host.request("session.snapshot", { session: await host.ready });
		if (!response.ok) return;
		const snapshot = response.result;
		this.tell(
			host,
			push("session.event", { conversation: "main", seq: snapshot.seq, type: "snapshot", snapshot }, host.session),
		);
	}

	private tell(host: Host, message: Push): void {
		for (const page of host.followers) page.send(message);
	}

	private follow(host: Host, page: Page): void {
		if (host.followers.size === 0) host.send({ type: "watched", watched: true });
		host.followers.add(page);
	}

	private unfollow(host: Host, page: Page): void {
		if (host.followers.delete(page) && host.followers.size === 0) host.send({ type: "watched", watched: false });
	}
}
