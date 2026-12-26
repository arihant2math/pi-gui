// One open session on the wire: its snapshot, the state beside its entries, and its events.
//
// Entries, messages and agent events are pi's own types, sent as they are. The page derives what it shows from them.
// A host holds several conversations: the main one, the side chat, and one per subagent. Each has a snapshot and a
// stream of events of the same shapes, so the page draws all of them with the same code.

import type { AgentMessage, AgentToolResult, ThinkingLevel } from "@earendil-works/pi-agent-core";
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
	/**
	 * The JSON text so far of the arguments of each call still being written, by its place in `streaming`'s content:
	 * the events go on with that text, and the message has it only parsed. Absent when no call is being written.
	 */
	streamingArgs?: Record<number, string>;
	/** The tool calls running right now, in the order they began. */
	toolCalls: RunningToolCall[];
	/**
	 * The person's `!` commands that are not yet entries, in the order they began: those that ended during a run, which
	 * become entries after it, then the one that runs. Only the main conversation has them.
	 */
	bash?: RunningCommand[];
	/** What the host waits for the person to decide, oldest first. */
	requests: UiRequest[];
	/** Events at or below this number are already in the snapshot. */
	seq: number;
	/** False for the server's read-only snapshot of a session no host has opened yet. */
	live: boolean;
}

/** A tool call that has begun and not ended, as its events told it so far. */
export interface RunningToolCall {
	toolCallId: string;
	toolName: string;
	args: unknown;
	/** What it had to show when it last said. */
	partialResult: AgentToolResult<unknown> | undefined;
	/** The call that made this one (a codemode script's), if any. */
	parentToolCallId: string | undefined;
	startedAt: number;
}

/** A `!` command of the person's that is not yet an entry, with the end of what it has written so far. */
export interface RunningCommand {
	command: string;
	output: string;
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
	/** The person's `!` command that is running. */
	bash: string | undefined;
}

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
	/**
	 * The tiers the current model offers, lowest first, so the standard one first. Empty when it offers none. A
	 * tier's `label` is its provider's word for it; its `note` says in a few words what choosing it costs.
	 */
	options: { id: string; label: string; note: string | undefined }[];
	/** The id of the tier requests ask for; empty when the model offers none. */
	selected: string;
	/** The id of the tier the last answer was really served at, when the provider says. */
	served: string | undefined;
}

/** How fast the model writes. */
export interface Speed {
	/** Tokens per second over the last second, while an answer streams. Sent a few times a second. */
	live: number | undefined;
	/**
	 * Of the last finished answer: its output tokens, the seconds they streamed for, and the wait for the first. One
	 * that came in one piece has no rate and no seconds; one that streamed nothing leaves this empty.
	 */
	last:
		| {
				tokensPerSecond: number | undefined;
				outputTokens: number;
				seconds: number | undefined;
				firstTokenMs: number;
		  }
		| undefined;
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

/**
 * One subagent of this session, running or finished. Its conversation is `agent:<id>`; that of a subagent it started
 * itself is `agent:<id>/<its id>`, and so on down.
 */
export interface Subagent {
	id: string;
	type: string;
	description: string;
	status: "running" | "completed" | "failed";
	/** The model it runs on, as `provider/id`. */
	model: string | undefined;
	/** When its last run began. */
	startedAt: number;
	endedAt: number | undefined;
	/** Why its last run failed. */
	error: string | undefined;
	/** The tool call that started its last run, for as long as the host that ran it lives. */
	toolCallId: string | undefined;
}

/**
 * The `details` of an `agent` or `send_message` tool call: how the subagent's run stands. Partial results carry it
 * while the run goes on, the result when it is over.
 */
export interface SubagentRun {
	id: string;
	agentType: string;
	/** What the agent is for, in a few words. Calls recorded by pi in a terminal lack it. */
	description?: string;
	status: "running" | "completed" | "failed";
	startedAt: number;
	endedAt?: number;
	/** Its own tool calls so far, not those its scripts make. */
	toolCalls: number;
	/** Dollars so far. */
	cost: number;
	/** Its latest tool call in a line. */
	lastAction?: string;
	/** Why it failed. */
	error?: string;
}

/**
 * What a side chat's thread has of the main conversation: it reads it, it starts from nothing, or it reads it and may
 * itself only read files.
 */
export type SideMode = "contextual" | "tangent" | "readonly";

/** The side chat of a session, as the main conversation's state and its own tell it. */
export interface SideChatState {
	mode: SideMode;
	/** It is answering, has questions waiting, or is handing its thread over. */
	busy: boolean;
}

/** Something the agent shows beside the conversation, in a pane of its own. */
export interface Canvas {
	id: string;
	title: string;
	kind: "html" | "markdown" | "image" | "code" | "diff";
	/** The text shown. Empty for an image, whose data `session.canvasImage` answers. */
	content: string;
	/** The file the canvas shows, when it was given as a path. */
	path: string | undefined;
	/** The language of a `code` canvas; without one the page reads it from `path`. */
	language: string | undefined;
	/** The line of a `code` canvas to bring into view, from 1. */
	line: number | undefined;
	/** Why the file at `path` gave no content, for the person to read. */
	error: string | undefined;
	/** When it was last shown or changed; a new value is new content. */
	updatedAt: number;
}

/** What the agent opens for the person: an address in a new tab, or a pane of the session by its kind. */
export type OpenTarget = { kind: "url"; url: string } | { kind: "pane"; pane: string; target: string | undefined };

/** A pane of a session's layout in one window, as the agent's `gui_state` reads it. */
export interface PaneState {
	/** "conversation", or the kind the page registers the pane's view under ("canvas"). */
	pane: string;
	/** Which one, where a view has a pane per target: a canvas's id. */
	target?: string;
	/** In sight in its window: not behind another tab. */
	visible: boolean;
	/** The pane its window's keys go to. */
	focused: boolean;
	/** The text the person selected in it, where it shows what the agent gave: a canvas. */
	selection?: string;
}

/** What one window shows of a session: whether it is in sight and has the keyboard, and the session's panes in it. */
export interface WindowState {
	visible: boolean;
	focused: boolean;
	panes: PaneState[];
}

/** A line the runtime wants the person to read: a load error, a model fallback, an extension's failure. */
export interface Diagnostic {
	level: "info" | "warning" | "error";
	message: string;
	detail: string | undefined;
	/** When the host said it: the same words from the session's next host are a new line. */
	at: number;
}

/** How an MCP server's tools reach the model: from codemode scripts, declared like built-in tools, found by a search, or not at all. */
export type McpExposure = "codemode" | "direct" | "deferred" | "hidden";

/** One MCP server as pi knows it. */
export interface McpServerInfo {
	name: string;
	scope: "user" | "project" | "extension";
	/** The `mcp.json` that defines it; none for one an extension registers. */
	file: string | undefined;
	/** The project's `mcp.json` that changes whether it is on or how it is exposed, when one does. */
	override: string | undefined;
	transport: "stdio" | "http";
	/** Its command line, or its address. */
	target: string;
	enabled: boolean;
	/** `unknown` outside a session, which alone connects servers. `disconnected`: the next call connects again. */
	state: "connected" | "connecting" | "disconnected" | "failed" | "needs-auth" | "disabled" | "unknown";
	/** Why it failed or dropped: what the server said, and the end of what a local one wrote. */
	error: string | undefined;
	exposure: McpExposure;
	/** Its tools once connected, each with how it is exposed. */
	tools: { name: string; description: string; exposure: McpExposure }[];
	/** Whether it is signed in to in the browser, so it can be signed in to and out of. */
	oauth: boolean;
	/** A sign-in going on, with the address to open once the server named it. */
	signIn: { url: string | undefined } | undefined;
}

/** The MCP servers of a folder, and the files they are written in. */
export interface McpServers {
	servers: McpServerInfo[];
	/** The person's `mcp.json`, whether or not it exists. */
	userFile: string;
	/** A trusted project's `mcp.json`: where a server is switched for this project alone. */
	projectFile: string | undefined;
	/** What pi couldn't read in those files. */
	errors: string[];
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
	autoCompaction: boolean;
	stats: SessionStats;
	gitBranch: string | undefined;
	tools: ToolInfo[];
	commands: CommandInfo[];
	/** The keys extensions bound, as pi writes keys ("ctrl+shift+p"); `session.shortcut` runs one. */
	shortcuts: { key: string; description: string | undefined }[];
	ui: ExtensionUi;
	serviceTier: ServiceTier;
	speed: Speed;
	kernel: Kernel;
	subagents: Subagent[];
	side: SideChatState;
	canvases: Canvas[];
	diagnostics: Diagnostic[];
	/** Whether project resources of the session's folder load. */
	projectTrusted: boolean;
	/** The model runs on an Anthropic subscription, where use from an app like this one is billed as extra usage. */
	extraUsage?: boolean;
	/** The MCP servers the session runs with, as they are connected now. */
	mcp: McpServers;
}

type PiEvent = JsonAgentSessionEvent;
type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * One of pi's session events as the wire carries it. As in pi's own JSON mode, a `message_update` holds its delta and
 * the usage so far, not the growing message, and a tool call's start names the call.
 *
 * `entry_appended` comes for every entry the session gains, messages included, right after the event that made it
 * (pi itself announces only some). An entry's images are `WireImage`s. Since every message arrives as an entry, the
 * events that would repeat messages come without them: the end of a turn and of a run, and `WireMessage`.
 */
export type WireAgentEvent =
	| Exclude<PiEvent, { type: "agent_end" | "turn_end" | "message_start" | "message_end" }>
	| Without<Extract<PiEvent, { type: "agent_end" }>, "messages">
	| Without<Extract<PiEvent, { type: "turn_end" }>, "message" | "toolResults">
	| (Without<Extract<PiEvent, { type: "message_start" | "message_end" }>, "message"> & { message: WireMessage });

/** The message a `message_start` or `message_end` is about: the assistant's whole, of any other only its role. */
export type WireMessage = AssistantMessage | { role: Exclude<AgentMessage["role"], "assistant"> };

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

/** Marks a `select` as the question whether to trust a project folder; its options are then `TrustAnswer`s. */
export interface TrustQuestion {
	folder: string;
	/** The folder above it, where trusting that one instead is offered. */
	parent: string | undefined;
}

/** pi's answers to the trust question: for good, for the parent folder too, or for this session only. */
export type TrustAnswer = "trust" | "trustParent" | "trustOnce" | "distrust" | "distrustOnce";

/** Something the host needs the person to decide before it goes on. */
export type UiRequest = { id: string; timeoutAt: number | undefined } & (
	| { kind: "select"; title: string; options: string[]; trust?: TrustQuestion }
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
	/** Fields of the state that changed: `patch` holds those with a value, `cleared` names those that have none now. */
	| { type: "state"; patch: Partial<SessionState>; cleared: (keyof SessionState)[] }
	/** The conversation changed in a way events do not describe: a reload, a tree move, a compaction. */
	| { type: "snapshot"; snapshot: SessionSnapshot }
	| { type: "ui_request"; request: UiRequest }
	/** A request is over: it was answered (in any window), it timed out, or its asker gave up. */
	| { type: "ui_dismiss"; id: string }
	| { type: "notify"; level: "info" | "warning" | "error"; message: string }
	/** An extension put text into the composer, or queued messages come back: `front`, before what is written. */
	| { type: "editor"; op: "set" | "paste" | "front"; text: string }
	/** What the codemode kernel's terminal shows next. `at`: how much it showed before, as `session.kernelReplay` counts. */
	| { type: "kernel_output"; data: string; at: number }
	/** The agent tells the person something they may not be looking at. The server sends it to every page. */
	| { type: "notification"; title: string; body: string | undefined }
	/** The agent opens something for the person. It never takes the keyboard from where they type. */
	| { type: "open"; target: OpenTarget }
	/** The agent asks what the windows show of the session: every page answers with `session.guiState`. */
	| { type: "gui_state"; id: string }
);

/** A message pi keeps in a session, re-exported for the page's models. */
export type { AgentMessage, SessionEntry };
