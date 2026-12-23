// Every method a page can call and every event a server pushes, with their types.
//
// `session.*` methods are answered by the session's host; the server relays them unchanged, adding nothing. A host
// therefore implements `SessionMethods` and the server implements the rest.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type {
	ConversationId,
	ModelRef,
	QueueMode,
	SessionEvent,
	SessionSnapshot,
	UiRequest,
	UiResponse,
} from "./session.ts";

/** A picture a person attached to a message. */
export interface ImageInput {
	mimeType: string;
	/** Base64. */
	data: string;
}

/** A session in the index, as the rail and the session search list it. */
export interface SessionSummary {
	id: string;
	file: string;
	cwd: string;
	name: string | undefined;
	/** The first words the person wrote, for a session without a name. */
	firstMessage: string | undefined;
	createdAt: number;
	modifiedAt: number;
	messageCount: number | undefined;
	/** The file this session was forked from. */
	parentFile: string | undefined;
	/** When the person settled it, while nothing was said in it since. */
	settledAt: number | undefined;
	/** When it last came back from being settled (protocol/settled.ts). */
	activeAt: number | undefined;
	/** Set only while a host has the session open. */
	status: "idle" | "working" | "waiting" | "failed" | undefined;
}

/** A hit of the session search. */
export interface SessionMatch {
	session: SessionSummary;
	/** The text around the match, when it was in a message. */
	excerpt: string | undefined;
}

/** A selectable model with whether its provider is signed in. */
export interface ModelInfo extends ModelRef {
	available: boolean;
	thinkingLevels: ThinkingLevel[];
	/** Dollars per million tokens. */
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
}

/** A provider and how the person is signed in to it. */
export interface ProviderInfo {
	id: string;
	name: string;
	methods: ("oauth" | "api_key")[];
	/** How it is signed in now: a stored sign-in, a key in the environment or `models.json`, or not at all. */
	auth: "oauth" | "api_key" | "environment" | "none";
}

/** A step of a sign-in the page shows while it goes on. */
export type LoginEvent =
	| { type: "auth_url"; url: string; instructions: string | undefined }
	| { type: "device_code"; url: string; code: string }
	| { type: "info"; message: string; links: { label: string; url: string }[] }
	| { type: "progress"; message: string }
	| { type: "prompt"; request: UiRequest }
	| { type: "prompt_dismiss"; id: string }
	| { type: "done"; error: string | undefined };

/** One MCP server as pi knows it. */
export interface McpServerInfo {
	name: string;
	scope: "user" | "project" | "extension";
	transport: "stdio" | "http";
	enabled: boolean;
	state: "connected" | "connecting" | "failed" | "needs-auth" | "disabled" | "unknown";
	error: string | undefined;
	exposure: "codemode" | "direct" | "deferred" | "hidden";
	tools: { name: string; description: string }[];
}

/** A resource pi loaded for a folder, as the Resources section lists it. */
export interface ResourceInfo {
	kind: "context" | "skill" | "prompt" | "theme" | "extension" | "system-prompt";
	name: string;
	path: string | undefined;
	description: string | undefined;
	source: string;
}

/** A node of a session's tree is pi's entry; this is what navigating to one answers. */
export interface NavigateResult {
	cancelled: boolean;
	/** The text of the message the person went back to, to put into the composer. */
	editorText: string | undefined;
}

/** Methods answered by a session's host. Every one takes the session's id; the server routes by it. */
export interface SessionMethods {
	"session.snapshot": { params: { session: string; conversation?: ConversationId }; result: SessionSnapshot };
	/** Send what the person wrote. While a run goes on, `behavior` says whether it steers or waits. */
	"session.prompt": {
		params: {
			session: string;
			conversation?: ConversationId;
			text: string;
			images?: ImageInput[];
			behavior?: "steer" | "followUp";
		};
		result: { disposition: "started" | "queued" | "handled" };
	};
	/** Stop the run. Queued messages come back so the page can put them into the draft. */
	"session.abort": {
		params: { session: string; conversation?: ConversationId };
		result: { steering: string[]; followUp: string[] };
	};
	"session.clearQueue": { params: { session: string }; result: { steering: string[]; followUp: string[] } };
	/** Run a `!` command of the person's. Its output arrives as `bash_execution_update` events. */
	"session.bash": {
		params: { session: string; command: string; excludeFromContext: boolean };
		result: { exitCode: number | undefined; cancelled: boolean };
	};
	"session.abortBash": { params: { session: string }; result: null };
	"session.compact": { params: { session: string; instructions?: string }; result: null };
	/** Stop whichever of these goes on: a compaction, a branch summary, a retry's wait. */
	"session.abortWork": { params: { session: string; what: "compaction" | "branchSummary" | "retry" }; result: null };
	"session.setModel": { params: { session: string; provider: string; id: string; persist: boolean }; result: null };
	"session.cycleModel": { params: { session: string; direction: "forward" | "backward" }; result: null };
	"session.setThinkingLevel": { params: { session: string; level: ThinkingLevel; persist: boolean }; result: null };
	"session.setScopedModels": { params: { session: string; models: { provider: string; id: string }[] }; result: null };
	"session.setServiceTier": { params: { session: string; tier: string }; result: null };
	"session.setName": { params: { session: string; name: string }; result: null };
	"session.setQueueModes": { params: { session: string; steering?: QueueMode; followUp?: QueueMode }; result: null };
	"session.setAuto": { params: { session: string; compaction?: boolean; retry?: boolean }; result: null };
	"session.setActiveTools": { params: { session: string; names: string[] }; result: null };
	/** Move the leaf inside the session's tree, optionally leaving a summary of the branch left behind. */
	"session.navigate": {
		params: { session: string; entryId: string; summarize: boolean; instructions?: string; label?: string };
		result: NavigateResult;
	};
	"session.setLabel": { params: { session: string; entryId: string; label: string | undefined }; result: null };
	/** The person's messages a fork can start from, across all branches. */
	"session.forkPoints": { params: { session: string }; result: { entryId: string; text: string }[] };
	/** Make a new session from this one: before a message of the person's, or at any entry (a clone at the leaf). */
	"session.fork": {
		params: { session: string; entryId: string; position: "before" | "at" };
		result: { cancelled: boolean; session: string | undefined; editorText: string | undefined };
	};
	"session.export": { params: { session: string; format: "html" | "jsonl"; path?: string }; result: { path: string } };
	"session.share": { params: { session: string }; result: { url: string } };
	"session.lastAnswer": { params: { session: string }; result: { text: string | undefined } };
	"session.systemPrompt": { params: { session: string }; result: { text: string } };
	/** Reload settings, extensions, skills, prompts, themes and context files. */
	"session.reload": { params: { session: string }; result: null };
	/** Completions for the arguments of an extension command. */
	"session.completeCommand": {
		params: { session: string; command: string; prefix: string };
		result: { value: string; label: string; description: string | undefined }[];
	};
	"session.uiRespond": { params: { session: string; id: string; response: UiResponse }; result: null };
	/** Run the extension shortcut bound to a key, if there is one. `draft` is what the composer holds, for it to read. */
	"session.shortcut": { params: { session: string; key: string; draft?: string }; result: { handled: boolean } };
	"session.kernelInput": { params: { session: string; data: string }; result: null };
	"session.kernelResize": { params: { session: string; cols: number; rows: number }; result: null };
	"session.kernelReset": { params: { session: string }; result: null };
	"session.cancelTask": { params: { session: string; name: string }; result: null };
	"session.stopSubagent": { params: { session: string; agent: string }; result: null };
	/** Hand the side chat's thread over to the main conversation. */
	"session.sideHandoff": { params: { session: string; instructions?: string }; result: null };
	"session.sideReset": { params: { session: string }; result: null };
	"session.closeCanvas": { params: { session: string; id: string }; result: null };
	/** The data of an image an entry refers to (`WireImage.blob`). The server serves it at `/blob/<session>/<blob>`. */
	"session.blob": { params: { session: string; blob: string }; result: { mimeType: string; data: string } };
}

/** Methods the server answers itself. */
export interface ServerMethods {
	/** Facts about this installation. */
	"global.info": {
		params: null;
		result: {
			version: string;
			piVersion: string;
			agentDir: string;
			home: string;
			extensions: { name: string; source: string }[];
		};
	};
	"sessions.list": { params: null; result: SessionSummary[] };
	"sessions.search": { params: { query: string; cwd?: string }; result: SessionMatch[] };
	/** Start a session in a folder. Nothing is written until its first message. */
	"sessions.create": { params: { cwd: string }; result: SessionSnapshot };
	/** Open a session and follow its events. Answers a read-only snapshot at once; the live one follows as an event. */
	"sessions.open": { params: { session: string }; result: SessionSnapshot };
	/** Stop following a session's events. */
	"sessions.close": { params: { session: string }; result: null };
	"sessions.rename": { params: { session: string; name: string }; result: null };
	/** Put a session away as done for now, or bring it back. */
	"sessions.settle": { params: { session: string; settled: boolean }; result: null };
	"sessions.delete": { params: { session: string }; result: null };
	"sessions.import": { params: { path: string; cwd?: string }; result: { session: string } };

	/** pi's settings: the merged values, and each scope's own. */
	"global.settings": {
		params: { cwd?: string };
		result: { merged: Record<string, unknown>; global: Record<string, unknown>; project: Record<string, unknown> };
	};
	/** Change one setting in one file. `key` is a path with dots ("compaction.enabled"); a null value removes it. */
	"global.setSetting": {
		params: { key: string; value: unknown; scope: "global" | "project"; cwd?: string };
		result: null;
	};
	"global.models": { params: null; result: ModelInfo[] };
	"global.providers": { params: null; result: ProviderInfo[] };
	/** Start a sign-in. Its steps arrive as `global.login` events with the same flow id. */
	"global.login": { params: { provider: string; method: "oauth" | "api_key" }; result: { flow: string } };
	"global.loginRespond": { params: { flow: string; id: string; response: UiResponse }; result: null };
	"global.loginCancel": { params: { flow: string }; result: null };
	"global.logout": { params: { provider: string }; result: null };
	"global.keybindings": { params: null; result: Record<string, string[]> };
	"global.trust": { params: { cwd: string }; result: { trusted: boolean | undefined; needsDecision: boolean } };
	"global.setTrust": { params: { cwd: string; trusted: boolean; remember: boolean; parent: boolean }; result: null };
	"global.mcpServers": { params: { cwd?: string }; result: McpServerInfo[] };
	"global.resources": { params: { cwd: string }; result: ResourceInfo[] };
	"global.changelog": { params: null; result: { markdown: string } };

	/** The names of the folders in a folder, hidden ones last, for the folder picker. `~` is the person's home. */
	"fs.folders": { params: { path: string }; result: { path: string; parent: string | undefined; folders: string[] } };
	/** Files and folders under `cwd` matching what was typed after `@`, best first, as paths from `cwd`. */
	"fs.find": { params: { cwd: string; query: string }; result: { path: string; folder: boolean }[] };
	/** Folders the person worked in lately, newest first. */
	"fs.recentFolders": { params: null; result: string[] };

	/** Start a shell on a pty. */
	"pty.open": { params: { cwd: string; cols: number; rows: number }; result: { id: string } };
	/** Follow a pty's output; answers what it wrote so far. */
	"pty.attach": { params: { id: string }; result: { data: string; exited: number | undefined } };
	"pty.write": { params: { id: string; data: string }; result: null };
	"pty.resize": { params: { id: string; cols: number; rows: number }; result: null };
	"pty.close": { params: { id: string }; result: null };
}

/** Every method by name. */
export interface Methods extends SessionMethods, ServerMethods {}

/** Every push by name. */
export interface Events {
	/** Sessions that appeared or changed in the index, and the ids of those that are gone. */
	"sessions.changed": { upserts: SessionSummary[]; removed: string[] };
	"session.event": SessionEvent;
	/** A host replaced its session by another (a fork, a clone, an extension's switch). */
	"session.replaced": { to: string };
	/** A session's host is gone. `error` says why when it did not end on purpose. */
	"session.closed": { error: string | undefined };
	"global.login": { flow: string; event: LoginEvent };
	/** Settings, sign-ins or the model list changed; re-read what you show of them. */
	"global.changed": { what: "settings" | "auth" | "models" | "keybindings" | "mcp" };
	"pty.data": { id: string; data: string };
	"pty.exit": { id: string; code: number };
}
