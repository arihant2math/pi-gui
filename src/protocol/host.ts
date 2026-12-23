// What the server and a host say to each other over the fork's IPC channel.
//
// The host answers `session.*` requests and pushes its conversation's events; the envelopes are the wire's own, so
// the server relays both ways without looking inside.

import type { Events, SessionMethods, SessionSummary } from "./methods.ts";
import type { Push, Request, Response } from "./wire.ts";

/** How a host gets its session. */
export type HostStart =
	| { kind: "new"; cwd: string }
	| { kind: "open"; file: string }
	| { kind: "import"; path: string; cwd: string | undefined };

/**
 * What the server sends a host. `start` is the first message, exactly once. A host that cannot start says why on its
 * standard error and exits with code 1; one that started sends nothing before `ready`.
 */
export type ToHost =
	| { type: "start"; start: HostStart }
	| { type: "request"; request: Request<keyof SessionMethods> }
	/** Settings, sign-ins or the model list changed outside this host. */
	| { type: "changed"; what: Events["global.changed"]["what"] }
	/** No page follows this session now, or one does again. A host nobody watches may stop when it has no work. */
	| { type: "watched"; watched: boolean };

/** What a host sends the server. */
export type FromHost =
	/** The session is ready to take requests. */
	| { type: "ready"; session: string; file: string | undefined; cwd: string }
	| { type: "response"; response: Response<keyof SessionMethods> }
	| { type: "push"; push: Push<"session.event" | "session.replaced"> }
	/** What the index shows of this session changed: its name, its status, its file once written. */
	| { type: "summary"; summary: Partial<SessionSummary> & { id: string } }
	/** The host changed settings, a sign-in or the model list; the server tells the others. */
	| { type: "changed"; what: Events["global.changed"]["what"] }
	/** The host has no work and nobody watching, and asks to be stopped. */
	| { type: "idle" };
