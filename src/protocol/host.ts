// What the server and a host say to each other over the fork's IPC channel.
//
// The host answers `session.*` requests and pushes its conversation's events; the envelopes are the wire's own, so
// the server relays both ways without looking inside. The host in turn asks the server for what the server holds.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { Events, PtyInfo, SessionMethods, SessionSummary } from "./methods.ts";
import type { Push, Request, Response } from "./wire.ts";

/** How a host gets its session. */
export type HostStart =
	/** A new session, on the model and at the thinking level the person chose for it where they chose. */
	| { kind: "new"; cwd: string; model?: { provider: string; id: string }; thinkingLevel?: ThinkingLevel }
	| { kind: "open"; file: string }
	| { kind: "import"; path: string; cwd: string | undefined }
	| ForkStart
	| SubagentStart;

/** A new session in `cwd` with what the session in `file` holds up to its entry `leafId`; nothing of it for `null`. */
export interface ForkStart {
	kind: "fork";
	file: string;
	cwd: string;
	leafId: string | null;
}

/**
 * How the host of a subagent starts. Its parent is another host, which forks it for one run: the host takes `prompt`,
 * says `done` when the run is over, and is stopped. Nobody answers it, so it asks nobody.
 */
export interface SubagentStart {
	kind: "subagent";
	/** The agent's id, which is its session's id. */
	id: string;
	cwd: string;
	/** The folder its session file is written to. */
	sessionDir: string;
	/** Its session file from an earlier run, to go on from. */
	file: string | undefined;
	/** A model as pi's `--model` takes it; the default one when absent. */
	model: string | undefined;
	thinking: ThinkingLevel | undefined;
	/** The only tools it gets; all of them when absent. */
	tools: string[] | undefined;
	excludeTools: string[] | undefined;
	/** Added to pi's system prompt, in order. */
	appendSystemPrompt: string[];
	/** How many agents stand between it and the person's session, itself included. */
	depth: number;
	/**
	 * Whether its folder's own pi resources load, where its parent decides that: in the parent's own folder and in a
	 * worktree made of it. Any other folder is trusted as the person saved for it, and not when they saved nothing.
	 */
	trusted: boolean | undefined;
	prompt: string;
}

/**
 * What a host asks the server: its session's terminals, which the server holds so that they outlive the host. A
 * terminal is named by its number among them, so a host reaches no other session's.
 */
export interface HostAsks {
	"terminal.list": { params: null; result: PtyInfo[] };
	/** Start a shell in a folder, as one of the session's terminals. */
	"terminal.open": { params: { cwd: string }; result: PtyInfo };
	/** What a terminal wrote so far, as a page that attaches is sent it, and the size it is written for. */
	"terminal.read": {
		params: { number: number };
		result: { data: string; cols: number; rows: number; exited: number | undefined };
	};
	/** Type into a terminal whose shell runs. */
	"terminal.write": { params: { number: number; data: string }; result: null };
}

/** The server's answer to the `ask` numbered `id`. An error is words a person can read. */
export type HostAnswer = { id: number } & (
	| { ok: true; result: HostAsks[keyof HostAsks]["result"] }
	| { ok: false; error: string }
);

/**
 * What the server sends a host. `start` is the first message, exactly once. A host that cannot start says why on its
 * standard error and exits with code 1; one that started sends nothing before `ready`.
 */
export type ToHost =
	| { type: "start"; start: HostStart }
	| { type: "request"; request: Request<keyof SessionMethods> }
	| { type: "answer"; answer: HostAnswer }
	/** Settings, sign-ins or the model list changed outside this host. */
	| { type: "changed"; what: Events["global.changed"]["what"] }
	/** No page follows this session now, or one does again. A host nobody watches may stop when it has no work. */
	| { type: "watched"; watched: boolean };

/** What a host sends the server. */
export type FromHost =
	/** The session is ready to take requests. */
	| { type: "ready"; session: string; file: string | undefined; cwd: string }
	| { type: "response"; response: Response<keyof SessionMethods> }
	| { type: "push"; push: Push<"session.event"> }
	/** A question to the server, answered by one `answer` with the same id. A subagent's host has nobody to ask. */
	| { type: "ask"; id: number; method: keyof HostAsks; params: HostAsks[keyof HostAsks]["params"] }
	/** The host replaced its session by another (an extension's fork or switch). `request`: the request that had it do so. */
	| { type: "replaced"; to: string; request: number | undefined }
	/** What the index shows of this session changed: its name, its status, its file once written. */
	| { type: "summary"; summary: Partial<SessionSummary> & { id: string } }
	/** The host changed settings, a sign-in or the model list; the server tells the others. */
	| { type: "changed"; what: Events["global.changed"]["what"] }
	/** The host has no work and nobody watching, and asks to be stopped. */
	| { type: "idle" }
	/** A subagent's host: its one run is over. */
	| { type: "done" };
