// One open session on the wire: its snapshot, the state beside its entries, and its events.
//
// Entries, messages and agent events are pi's own types, sent as they are. The page derives what it shows from them.
// A host holds several conversations: the main one, the side chat, and one per subagent. Each has a snapshot and a
// stream of events of the same shapes, so the page draws all of them with the same code.

import type { AgentMessage, ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { JsonAgentSessionEvent, SessionEntry, SessionHeader, SessionStats } from "@earendil-works/pi-coding-agent";

/** Which line of talk in a session: the main one, the side chat, or a subagent by its id. */
export type ConversationId = "main" | "side" | `agent:${string}`;

/** A model by its two names, with what the page needs to describe it. */
export interface ModelRef {
	provider: string;
	id: string;
	name: string;
	reasoning: boolean;
	images: boolean;
	contextWindow: number;
}

/** Everything the page needs to draw a conversation from nothing. */
export interface SessionSnapshot {
	sessionId: string;
	conversation: ConversationId;
	/** Absent until the first message: pi writes a session's file lazily. */
	file: string | undefined;
	cwd: string;
	header: SessionHeader | undefined;
	/** The whole tree in file order. Image data is replaced by a `blob` URL (`WireImage`). */
	entries: SessionEntry[];
	leafId: string | null;
	state: SessionState;
	/** The assistant message being written right now, if any. */
	streaming: AssistantMessage | undefined;
	/** What the host waits for the person to decide, oldest first. */
	requests: UiRequest[];
	/** Events at or below this number are already in the snapshot. */
	seq: number;
	/** False for the server's read-only snapshot of a session no host has opened yet. */
	live: boolean;
}

/** An image in an entry as the wire carries it: pi's `ImageContent` with its data moved behind a URL. */
export interface WireImage {
	type: "image";
	mimeType: string;
	data: "";
	blob: string;
}

/** What the agent is doing besides nothing. */
export interface Activity {
	/** A run is going on, or one is about to continue. */
	running: boolean;
	compacting: "manual" | "threshold" | "overflow" | undefined;
	summarizingBranch: boolean;
	retry: { attempt: number; maxAttempts: number; until: number; error: string } | undefined;
	/** A `!` command of the person's is running. */
	bash: boolean;
}

/** A queue mode of pi's: deliver queued messages one per turn, or all at once. */
export type QueueMode = "all" | "one-at-a-time";

/** A command the composer offers after `/` besides the built-in ones. */
export interface CommandInfo {
	name: string;
	description: string | undefined;
	kind: "extension" | "prompt" | "skill";
	argumentHint: string | undefined;
	/** Where it comes from, in words: "user", "project", a package's name. */
	source: string;
}

/** A tool the session knows. */
export interface ToolInfo {
	name: string;
	description: string;
	active: boolean;
	source: string;
}

/** Text an extension styled for a terminal, already converted: plain text and the HTML of its colours. */
export interface StyledText {
	text: string;
	html: string;
}

/** What extensions put on the screen through `ctx.ui`. */
export interface ExtensionUi {
	statuses: Record<string, StyledText>;
	widgets: { key: string; placement: "aboveEditor" | "belowEditor"; lines: StyledText[] }[];
	title: string | undefined;
	workingMessage: string | undefined;
	workingVisible: boolean;
	hiddenThinkingLabel: string | undefined;
}

/** The tier a provider serves requests at, chosen per provider family. */
export interface ServiceTier {
	/** The tiers the current model offers, the standard one first. Empty when it offers none. */
	options: { id: string; label: string; note: string | undefined }[];
	selected: string;
	/** The tier the last answer was really served at, when the provider says. */
	served: string | undefined;
}

/** How fast the model writes. */
export interface Speed {
	/** Tokens per second right now, while an answer streams. */
	live: number | undefined;
	/** Of the last finished answer. */
	last: { tokensPerSecond: number; outputTokens: number; seconds: number; firstTokenMs: number } | undefined;
}

/** A background task of the codemode kernel. */
export interface KernelTask {
	name: string;
	startedAt: number;
	/** Its last tool call or progress line. */
	activity: string | undefined;
}

/** The codemode kernel: whether its process is up, and its background tasks. */
export interface Kernel {
	running: boolean;
	tasks: KernelTask[];
}

/** One subagent of this session. */
export interface Subagent {
	id: string;
	type: string;
	description: string;
	status: "running" | "completed" | "failed";
	model: string | undefined;
	startedAt: number;
	endedAt: number | undefined;
	toolCalls: number;
	cost: number;
	lastAction: string | undefined;
	error: string | undefined;
	/** The tool call that launched it, so the transcript can link the two. */
	toolCallId: string | undefined;
}

/** Something the agent shows beside the conversation. */
export interface Canvas {
	id: string;
	title: string;
	kind: "html" | "markdown" | "image" | "code" | "diff";
	/** The content itself, or for an image a URL. */
	content: string;
	language: string | undefined;
	updatedAt: number;
}

/** A line the runtime wants the person to read: a load error, a model fallback, an extension's failure. */
export interface Diagnostic {
	level: "info" | "warning" | "error";
	message: string;
	detail: string | undefined;
}

/** The state of a conversation that is not in its entries. Sent whole in a snapshot, then field by field. */
export interface SessionState {
	name: string | undefined;
	model: ModelRef | undefined;
	/** Under a virtual model: the model that answered last. */
	routedModel: ModelRef | undefined;
	thinkingLevel: ThinkingLevel;
	thinkingLevels: ThinkingLevel[];
	/** The models model cycling goes through; empty means every available model. */
	scopedModels: ModelRef[];
	activity: Activity;
	queue: { steering: string[]; followUp: string[] };
	steeringMode: QueueMode;
	followUpMode: QueueMode;
	autoCompaction: boolean;
	autoRetry: boolean;
	stats: SessionStats;
	gitBranch: string | undefined;
	tools: ToolInfo[];
	commands: CommandInfo[];
	ui: ExtensionUi;
	serviceTier: ServiceTier;
	speed: Speed;
	kernel: Kernel;
	subagents: Subagent[];
	canvases: Canvas[];
	diagnostics: Diagnostic[];
	/** Whether project resources of the session's folder load. */
	projectTrusted: boolean;
}

/**
 * One of pi's session events as the wire carries it, which is how pi's own JSON mode sends them: `message_update` holds
 * its delta and the usage so far, not the growing message, and a tool call's start names the call.
 *
 * `entry_appended` comes for every entry the session gains, messages included, right after the event that made it
 * (pi itself announces only some). An entry's images are `WireImage`s.
 */
export type WireAgentEvent = JsonAgentSessionEvent;

/** The delta of a `message_update`. */
export type WireAssistantEvent = Extract<WireAgentEvent, { type: "message_update" }>["assistantMessageEvent"];

/** One question of a form the agent asks the person. */
export type FormQuestion =
	| { id: string; kind: "text"; question: string; placeholder: string | undefined; multiline: boolean }
	| {
			id: string;
			kind: "choice";
			question: string;
			options: { label: string; description: string | undefined }[];
			multiple: boolean;
			allowOther: boolean;
	  };

/** Something the host needs the person to decide before it goes on. */
export type UiRequest = { id: string; timeoutAt: number | undefined } & (
	| { kind: "select"; title: string; options: string[] }
	| { kind: "confirm"; title: string; message: string }
	| { kind: "input"; title: string; placeholder: string | undefined; secret: boolean }
	| { kind: "editor"; title: string; prefill: string }
	| { kind: "form"; title: string; reason: string | undefined; questions: FormQuestion[] }
);

/** The person's answer to a `UiRequest`. A form answers with a text or the chosen labels per question id. */
export type UiResponse =
	| { kind: "value"; value: string | boolean | Record<string, string | string[]> }
	| { kind: "cancelled" };

/** What a host pushes about one conversation. `seq` rises by one per event of a conversation. */
export type SessionEvent = { conversation: ConversationId; seq: number } & (
	| { type: "agent"; event: WireAgentEvent }
	| { type: "state"; patch: Partial<SessionState> }
	/** The conversation changed in a way events do not describe: a reload, a tree move, a compaction. */
	| { type: "snapshot"; snapshot: SessionSnapshot }
	| { type: "ui_request"; request: UiRequest }
	/** A request is over: it was answered (in any window), it timed out, or its asker gave up. */
	| { type: "ui_dismiss"; id: string }
	| { type: "notify"; level: "info" | "warning" | "error"; message: string }
	/** An extension put text into the composer. */
	| { type: "editor"; op: "set" | "paste"; text: string }
	/** Bytes the codemode kernel wrote to its terminal. */
	| { type: "kernel_output"; data: string }
);

/** A message pi keeps in a session, re-exported for the page's models. */
export type { AgentMessage, SessionEntry };
