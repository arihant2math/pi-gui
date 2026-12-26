// The seam between the host and its built-in features: what a feature is, and what the host gives it.

import type {
	AgentSession,
	AgentSessionRuntime,
	ExtensionFactory,
	InlineExtension,
} from "@earendil-works/pi-coding-agent";
import type { HostAsks } from "../protocol/host.ts";
import type { Events, ImageInput, SessionMethods } from "../protocol/methods.ts";
import type {
	ConversationId,
	SessionEvent,
	SessionSnapshot,
	SessionState,
	UiRequest,
	UiResponse,
} from "../protocol/session.ts";

/** One handler per `session.*` method, taking the method's params and answering its result. */
export type SessionHandlers = {
	[M in keyof SessionMethods]: (
		params: SessionMethods[M]["params"],
	) => SessionMethods[M]["result"] | Promise<SessionMethods[M]["result"]>;
};

type Body<T> = T extends unknown ? Omit<T, "conversation" | "seq"> : never;
type Question<T> = T extends unknown ? Omit<T, "id" | "timeoutAt"> : never;

/** An event before its conversation numbers it. */
export type EventBody = Body<SessionEvent>;

/** A request before the host gives it an id and a deadline. */
export type UiQuestion = Question<UiRequest>;

type Params<M extends keyof SessionMethods> = SessionMethods[M]["params"];
type Result<M extends keyof SessionMethods> = SessionMethods[M]["result"];

/**
 * What a feature supplies for a conversation it opens beside the main one. Only `snapshot` is required: a method the
 * page calls on the conversation without its member here answers "Not available."
 */
export interface ConversationSource {
	/** The conversation as it is now, under its own id. Its `seq` is that of the last event emitted (`Conversation.seq`). */
	snapshot(): SessionSnapshot | Promise<SessionSnapshot>;
	/** What the person sent to this conversation (`session.prompt`). */
	prompt?(text: string, images: ImageInput[]): Promise<SessionMethods["session.prompt"]["result"]>;
	/** Stop what this conversation is doing (`session.abort`). */
	abort?(): Promise<void>;
	/** Empty its queue and answer what was in it (`session.clearQueue`). */
	clearQueue?(): Result<"session.clearQueue"> | Promise<Result<"session.clearQueue">>;
	/** Take one queued message out and answer its text; fail when it is no longer queued (`session.removeQueued`). */
	removeQueued?(kind: Params<"session.removeQueued">["kind"], index: number, text: string): string | Promise<string>;
	/** Run a `!` command of the person's (`session.bash`). */
	bash?(command: string, excludeFromContext: boolean): Promise<Result<"session.bash">>;
	/** Stop the `!` command (`session.abortBash`). */
	abortBash?(): void;
	/** Stop a compaction, a branch summary or a retry's wait (`session.abortWork`). */
	abortWork?(what: Params<"session.abortWork">["what"]): void;
	/** Change its model (`session.setModel`). */
	setModel?(provider: string, id: string, persist: boolean): Promise<void>;
	/** Go to the next or the previous model (`session.cycleModel`). */
	cycleModel?(direction: Params<"session.cycleModel">["direction"]): Promise<Result<"session.cycleModel">>;
	/** Change its thinking level (`session.setThinkingLevel`). */
	setThinkingLevel?(level: Params<"session.setThinkingLevel">["level"], persist: boolean): void | Promise<void>;
	/** `scopedModels` or `autoCompaction` of the main conversation's state changed: they are the whole session's. */
	settingsChanged?(): void;
	/** The image one of its entries names by `blob` (`session.blob`). */
	blob?(blob: string): Result<"session.blob"> | Promise<Result<"session.blob">>;
}

/** The event stream of a conversation a feature opened. */
export interface Conversation {
	/** The number of the last event emitted. */
	readonly seq: number;
	emit(event: EventBody): void;
	/** Forget the conversation: its snapshot is no longer answered. */
	close(): void;
}

/** What the host gives a feature, and nothing more. */
export interface HostContext {
	/** pi's runtime. It exists from the first `session_start` on, not while extensions load. */
	readonly runtime: AgentSessionRuntime;
	/** The current session, from the first `session_start` on. A fork or a switch replaces it, so do not keep it. */
	readonly session: AgentSession;
	/** The main conversation's state as the page has it. */
	readonly state: Readonly<SessionState>;
	/** Set fields of the main conversation's state and tell the page. */
	patchState(patch: Partial<SessionState>): void;
	/** Push an event of the main conversation. */
	emit(event: EventBody): void;
	/** Open the side chat or a subagent's conversation. */
	open(id: Exclude<ConversationId, "main">, source: ConversationSource): Conversation;
	/** Ask the person. Answers `cancelled` when the signal aborts or the time runs out. */
	ask(question: UiQuestion, options?: { signal?: AbortSignal; timeout?: number }): Promise<UiResponse>;
	/** Tell the person one line. */
	notify(message: string, level?: "info" | "warning" | "error"): void;
	/** Reload settings, extensions and resources as pi's `/reload` does, once, when the session is idle. */
	reloadWhenIdle(): void;
	/** Say that this host changed pi's settings, a sign-in or the model list: the other sessions and the pages re-read. */
	announce(what: Changed): void;
	/** Ask the server for what it holds of the session. Fails with the server's words, and in a subagent. */
	askServer<M extends keyof HostAsks>(method: M, params: HostAsks[M]["params"]): Promise<HostAsks[M]["result"]>;
}

/** What of pi's shared state changed. */
export type Changed = Events["global.changed"]["what"];

/** A built-in feature of the host: an extension, plus the session methods and state it owns. */
export interface Feature {
	name: string;
	/** What the page lists it as among the extensions; none for one that only serves another. */
	title?: string;
	/** pi's extension factory for this feature; it closes over `host`. */
	extension(host: HostContext): InlineExtension | ExtensionFactory;
	/** Handlers for the `session.*` methods this feature owns. */
	methods?(host: HostContext): Partial<SessionHandlers>;
	/** pi's shared state changed outside this host, which has re-read it: take what the feature keeps of it anew. */
	changed?(host: HostContext, what: Changed): void;
}
