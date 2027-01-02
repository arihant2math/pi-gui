// Every method a page can call and every event a server pushes, with their types.
//
// `session.*` methods are answered by the session's host; the server relays them unchanged, and only for
// `session.fork` does something itself: it starts the new session's host. A host therefore implements `SessionMethods`
// and the server implements the rest.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { CacheWarmingStatus } from "@earendil-works/pi-coding-agent";
import type { ChangedFiles, FilePatch, Review, RevisionRange, StackRead } from "./changes.ts";
import type { ForkStart } from "./host.ts";
import type {
	ConversationId,
	McpExposure,
	McpServers,
	ModelRef,
	SessionEvent,
	SessionSnapshot,
	SideMode,
	UiRequest,
	UiResponse,
	WindowState,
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
	/** When it last came back from being settled: the person brought it back, or somebody wrote in it. */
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

/** Where a session is shared: an artifact on Radius, or a secret gist on GitHub. */
export type ShareDestination = "radius" | "gist";

/** Who can open a session shared on Radius: the members of the person's organization, or anyone with the link. */
export type ShareVisibility = "organization" | "public";

/** A provider and how the person is signed in to it. */
export interface ProviderInfo {
	id: string;
	name: string;
	methods: ("oauth" | "api_key")[];
	/** How it is signed in now: a stored sign-in, a key in the environment or `models.json`, or not at all. */
	auth: "oauth" | "api_key" | "environment" | "none";
	/** The provider's own words for signing in with an account ("Sign in with ChatGPT"), where it has them. */
	accountLabel: string | undefined;
	/** Whether an account of it is a subscription. */
	subscription: boolean;
	/** For `environment`: where the key comes from, as pi names it (a variable's name), or `models.json`. */
	source: string | undefined;
	/** A stored sign-in that no longer gives a key. */
	stale: boolean;
}

/** What pi starts a session with: the models model cycling goes through, the default model, the levels models think at. */
export interface ModelDefaults {
	/** The models in the cycle, in its order, each with the thinking level its entry pins; `undefined`: every model. */
	enabled: { provider: string; id: string; thinkingLevel: ThinkingLevel | undefined }[] | undefined;
	/** Entries of `enabledModels` that name no model a signed-in provider offers, as they are written. */
	unmatched: string[];
	model: { provider: string; id: string } | undefined;
	/** The model a new session starts on now: the default where it can be used, else the one pi falls back to. */
	start: { provider: string; id: string } | undefined;
	/** The saved level models start thinking at; none: pi's own, medium. */
	thinkingLevel: ThinkingLevel | undefined;
	/** The level a model starts at where it has one of its own, by `provider/id`. */
	thinkingLevels: Record<string, ThinkingLevel>;
	/** The person's `models.json`, whether or not it exists. */
	modelsFile: string;
	/** What is wrong with that file, when pi couldn't read it. */
	error: string | undefined;
}

/** A step of a sign-in the page shows while it goes on. */
export type LoginEvent =
	| { type: "auth_url"; url: string; instructions: string | undefined }
	| { type: "device_code"; url: string; code: string }
	| { type: "info"; message: string; links: { label: string; url: string }[] }
	| { type: "progress"; message: string }
	| { type: "prompt"; request: UiRequest }
	| { type: "prompt_dismiss"; id: string }
	/** Over. After a sign-in that left no usable default model, `model` is the provider's that became the default. */
	| { type: "done"; error: string | undefined; model?: ModelRef };

/** A resource pi loaded for a folder, as the Resources section lists it. */
export interface ResourceInfo {
	/** `system-prompt` replaces the system prompt, `append-system-prompt` adds to it. */
	kind: "context" | "system-prompt" | "append-system-prompt" | "skill" | "prompt" | "theme" | "extension";
	name: string;
	path: string | undefined;
	description: string | undefined;
	/** None: a context file of a folder above the project's. */
	source: ResourceSource | undefined;
}

/**
 * Where a resource comes from: the person's own pi folder or `~/.agents`, the project's folder, a package named in
 * pi's settings (`name` as the settings write it: "npm:pi-btw"), or the app itself.
 */
export type ResourceSource =
	| { from: "person" }
	| { from: "project" }
	| { from: "package"; name: string }
	| { from: "builtin"; app: "pi" | "pi-gui" };

/** What pi's loader said about a resource it skipped or doubted. */
export interface ResourceWarning {
	kind: "skill" | "prompt" | "theme";
	path: string | undefined;
	/** pi's words: "description is required". */
	message: string;
	/** The file of the same name that was loaded in its place. */
	shadowedBy: string | undefined;
}

/** What pi loads for a folder: the resources in load order, and the loader's warnings. */
export interface FolderResources {
	resources: ResourceInfo[];
	warnings: ResourceWarning[];
}

/** A node of a session's tree is pi's entry; this is what navigating to one answers. */
export interface NavigateResult {
	/** Nothing moved: an extension refused, or the person stopped the summary (`aborted`). */
	cancelled: boolean;
	/** The person stopped the summary of the branch being left. */
	aborted: boolean;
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
	/**
	 * Stop the run. Queued messages come back so the page can put them into the draft. A subagent is stopped as its
	 * conversation: `agent:<path>`, its id or for one a subagent started the ids down to it, by "/".
	 */
	"session.abort": {
		params: { session: string; conversation?: ConversationId };
		result: { steering: string[]; followUp: string[] };
	};
	"session.clearQueue": {
		params: { session: string; conversation?: ConversationId };
		result: { steering: string[]; followUp: string[] };
	};
	/**
	 * Take one queued message out and answer its text. `index` is its place in `state.queue` and `text` what the page
	 * shows there: if the queue moved on since, the message is found by its text, and it fails when it is gone.
	 */
	"session.removeQueued": {
		params: {
			session: string;
			conversation?: ConversationId;
			kind: "steering" | "followUp";
			index: number;
			text: string;
		};
		result: { text: string };
	};
	/** Run a `!` command of the person's. Its output arrives as `bash_execution_update` events. */
	"session.bash": {
		params: { session: string; conversation?: ConversationId; command: string; excludeFromContext: boolean };
		result: { exitCode: number | undefined; cancelled: boolean };
	};
	"session.abortBash": { params: { session: string; conversation?: ConversationId }; result: null };
	/** Compact the context, stopping a run first. Answers once it is over; how it ended is in `compaction_end`. */
	"session.compact": { params: { session: string; instructions?: string }; result: null };
	/** Stop whichever of these goes on: a compaction, a branch summary, a retry's wait. */
	"session.abortWork": {
		params: { session: string; conversation?: ConversationId; what: "compaction" | "branchSummary" | "retry" };
		result: null;
	};
	"session.setModel": {
		params: { session: string; conversation?: ConversationId; provider: string; id: string; persist: boolean };
		result: null;
	};
	/** Go to the next or the previous model of the cycle. `changed` is false where there is no other; `scoped`: the cycle is a chosen list. */
	"session.cycleModel": {
		params: { session: string; conversation?: ConversationId; direction: "forward" | "backward" };
		result: { changed: boolean; scoped: boolean };
	};
	"session.setThinkingLevel": {
		params: { session: string; conversation?: ConversationId; level: ThinkingLevel; persist: boolean };
		result: null;
	};
	"session.setScopedModels": {
		params: { session: string; models: { provider: string; id: string; thinkingLevel?: ThinkingLevel }[] };
		result: null;
	};
	/** Act on one of the session's MCP servers. `signIn` answers once the sign-in is over; `cancelSignIn` ends one. */
	"session.mcpAct": {
		params: { session: string; server: string; act: "reconnect" | "signIn" | "cancelSignIn" | "signOut" };
		result: null;
	};
	"session.setServiceTier": { params: { session: string; tier: string }; result: null };
	"session.setName": { params: { session: string; name: string }; result: null };
	/** Settle the session or bring it back, as an entry in its file. Pages ask the server (`sessions.settle`). */
	"session.setSettled": { params: { session: string; settled: boolean }; result: null };
	"session.setActiveTools": { params: { session: string; names: string[] }; result: null };
	/** Move the leaf inside the session's tree, optionally leaving a summary of the branch left behind. */
	"session.navigate": {
		params: { session: string; entryId: string; summarize: boolean; instructions?: string; label?: string };
		result: NavigateResult;
	};
	"session.setLabel": { params: { session: string; entryId: string; label: string | undefined }; result: null };
	/**
	 * Make a new session from this one, which goes on as it is: before a message of the person's, or at any entry (a
	 * clone at the leaf). The host only says in `start` what the new session starts from; the server starts a host for
	 * it and answers the page with its id.
	 */
	"session.fork": {
		params: { session: string; entryId: string; position: "before" | "at" };
		result: {
			cancelled: boolean;
			session: string | undefined;
			editorText: string | undefined;
			start?: ForkStart;
		};
	};
	/**
	 * Write the session to a file and answer its absolute path. `path` may start with `~` and counts from the session's
	 * folder; without one the file goes into that folder under the name pi gives it.
	 */
	"session.export": { params: { session: string; format: "html" | "jsonl"; path?: string }; result: { path: string } };
	/**
	 * Upload the session and answer the address of its page. Without a `destination` pi's setting decides; `visibility`
	 * is for Radius, the organization when left out.
	 */
	"session.share": {
		params: { session: string; destination?: ShareDestination; visibility?: ShareVisibility };
		result: { url: string; destination: ShareDestination };
	};
	"session.systemPrompt": { params: { session: string }; result: { text: string } };
	/** Reload settings, extensions, skills, prompts, themes and context files. */
	"session.reload": { params: { session: string }; result: null };
	/** Write the session's messages to pi's debug log, as its `/debug` does; answers the log's path. */
	"session.debugLog": { params: { session: string }; result: { path: string } };
	/** How pi keeps this session's prompt cache warm: the setting, and what its warmer does now. */
	"session.cacheWarming": {
		params: { session: string };
		result: { mode: string; status: CacheWarmingStatus | undefined };
	};
	/** Completions for the arguments of an extension command. */
	"session.completeCommand": {
		params: { session: string; command: string; prefix: string };
		result: { value: string; label: string; description: string | undefined }[];
	};
	"session.uiRespond": { params: { session: string; id: string; response: UiResponse }; result: null };
	/** Run the extension shortcut bound to a key, if there is one. `draft` is what the composer holds, for it to read. */
	"session.shortcut": { params: { session: string; key: string; draft?: string }; result: { handled: boolean } };
	/** What the kernel's terminal showed lately, for a page that starts watching; `end`: how much it ever showed. */
	"session.kernelReplay": { params: { session: string }; result: { data: string; end: number } };
	/** What the person typed into the kernel's terminal. */
	"session.kernelInput": { params: { session: string; data: string }; result: null };
	"session.kernelResize": { params: { session: string; cols: number; rows: number }; result: null };
	/** Kill the kernel's process, and with it every global and background task; the next script starts a new one. */
	"session.kernelReset": { params: { session: string }; result: null };
	"session.cancelTask": { params: { session: string; name: string }; result: null };
	/**
	 * Hand the side chat's thread, or a summary of it, to the main conversation as a message of the person's, with
	 * what to do with it; the thread then starts over. Fails while the thread has no finished exchange.
	 */
	"session.sideHandoff": { params: { session: string; instructions?: string; summarize?: boolean }; result: null };
	/** Start the side chat's thread over, as one that reads the main conversation unless `mode` says otherwise. */
	"session.sideReset": { params: { session: string; mode?: SideMode }; result: null };
	/**
	 * Send the person's comments on the repository's changes to the agent, as one message it reads at once or, while
	 * a run goes on, when that run ends. Answers as soon as pi took it.
	 */
	"session.sendReview": { params: { session: string; review: Review }; result: null };
	/** Remove a canvas from the session, as the agent's own close does. */
	"session.closeCanvas": { params: { session: string; id: string }; result: null };
	/** What an `html` canvas sent with `pi.send(value)`; the agent's `canvas_wait` answers it. */
	"session.canvasEvent": { params: { session: string; id: string; value: unknown }; result: null };
	/** The picture of an `image` canvas, read from its file when it was shown by path. */
	"session.canvasImage": { params: { session: string; id: string }; result: { mimeType: string; data: string } };
	/** A page's answer to a `gui_state` event: what it shows of the session, `null` while the session is not on its screen. */
	"session.guiState": { params: { session: string; id: string; window: WindowState | null }; result: null };
	/** The data of an image an entry refers to (`WireImage.blob`). The server serves it at `/blob/<session>/<blob>`. */
	"session.blob": { params: { session: string; blob: string }; result: { mimeType: string; data: string } };
}

/** A terminal: a shell on a pty. */
export interface PtyInfo {
	id: string;
	/** Its number among its session's terminals, the lowest free one when it opened. */
	number: number;
	/** The folder its shell started in. */
	cwd: string;
	/** Its shell's exit code, once it ended. */
	exited: number | undefined;
}

/** When this Mac stays awake with nobody at it, and how long it lets a phone in. */
export interface AwaySettings {
	/** Stay awake while a session is at work. */
	whileWorking: boolean;
	/** Stay awake on battery too, for a session or a phone. */
	onBattery: boolean;
	/** Keep the display on while staying awake. */
	display: boolean;
	/** Hours after the person's last message from which a session at work keeps nothing awake any more. */
	workHours: number;
	/** Hours without a phone or a session at work after which phone access ends. */
	phoneHours: number;
}

/** A phone that may connect while phone access is on. */
export interface PairedPhone {
	/** Its public key. */
	id: string;
	name: string;
	connected: boolean;
}

/** Whether this Mac stays awake now, and the phones it lets in. */
export interface AwayState {
	settings: AwaySettings;
	/** Something keeps it awake now. */
	awake: boolean;
	onBattery: boolean;
	/**
	 * Phone access while it is on: when it ends (none while a phone is connected or a session is at work), and whether
	 * this Mac stays awake for it on battery whatever the setting says.
	 */
	access: { until: number | undefined; battery: boolean } | undefined;
	phones: PairedPhone[];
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
			/** The folder the server was started in from a terminal, as `pi` is; absent where that says nothing. */
			launchFolder?: string;
		};
	};
	"sessions.list": { params: null; result: SessionSummary[] };
	"sessions.search": { params: { query: string; cwd?: string }; result: SessionMatch[] };
	/** Start a session in a folder. Nothing is written until its first message. */
	"sessions.create": {
		params: {
			cwd: string;
			/** The model to start on in place of pi's default, and the level to think at in place of the model's. */
			model?: { provider: string; id: string };
			thinkingLevel?: ThinkingLevel;
		};
		result: SessionSnapshot;
	};
	/** Open a session and follow its events. Answers a read-only snapshot at once; the live one follows as an event. */
	"sessions.open": { params: { session: string }; result: SessionSnapshot };
	/** Stop following a session's events. */
	"sessions.close": { params: { session: string }; result: null };
	"sessions.rename": { params: { session: string; name: string }; result: null };
	/** Put a session away as done for now, or bring it back. */
	"sessions.settle": { params: { session: string; settled: boolean }; result: null };
	"sessions.delete": { params: { session: string }; result: null };
	/**
	 * Copy a session's file into pi's sessions, to work in `cwd` from then on where one is given. `imported` is false
	 * when that session was here already. Without `cwd`, a session whose own folder isn't here is not imported:
	 * `folderGone` names that folder, for the person to choose another.
	 */
	"sessions.import": {
		params: { path: string; cwd?: string };
		result: { session: string; imported: boolean } | { folderGone: string };
	};
	/** End a session's host now, as pi's `/quit` ends pi; the session's file stays. */
	"sessions.stop": { params: { session: string }; result: null };

	/** pi's settings: the merged values, each scope's own, and the files pi couldn't read, whose values are missing. */
	"global.settings": {
		params: { cwd?: string };
		result: {
			merged: Record<string, unknown>;
			global: Record<string, unknown>;
			project: Record<string, unknown>;
			errors: { scope: "global" | "project"; path: string; why: string }[];
		};
	};
	/** Change one setting in one file. `key` is a path with dots ("compaction.enabled"); a null value removes it. */
	"global.setSetting": {
		params: { key: string; value: unknown; scope: "global" | "project"; cwd?: string };
		result: null;
	};
	"global.models": { params: null; result: ModelInfo[] };
	"global.modelDefaults": { params: null; result: ModelDefaults };
	/** Save the model new sessions start on. While a list of cycled models exists, the model joins it, as in pi. */
	"global.setDefaultModel": { params: { provider: string; id: string }; result: null };
	"global.providers": { params: null; result: ProviderInfo[] };
	/** Start a sign-in. Its steps arrive as `global.login` events with the same flow id. */
	"global.login": { params: { provider: string; method: "oauth" | "api_key" }; result: { flow: string } };
	"global.loginRespond": { params: { flow: string; id: string; response: UiResponse }; result: null };
	"global.loginCancel": { params: { flow: string }; result: null };
	"global.logout": { params: { provider: string }; result: null };
	/** The keys of each of pi's actions, and what is wrong with `keybindings.json` when pi couldn't read it. */
	"global.keybindings": { params: null; result: { keys: Record<string, string[]>; error: string | undefined } };
	"global.trust": {
		params: { cwd: string };
		result: {
			/** None: nobody decided, and a session there asks. */
			trusted: boolean | undefined;
			/** Whether the folder has pi resources of its own, which is what trust is about. */
			hasResources: boolean;
			/** The saved decision that holds for it: the folder's `own`, or the nearest one of a folder above it. */
			saved: { path: string; trusted: boolean; own: boolean } | undefined;
		};
	};
	/** Save a decision for good: for the folder, or with `parent` for the folder above it. */
	"global.setTrust": { params: { cwd: string; trusted: boolean; parent: boolean }; result: null };
	"global.mcpServers": { params: { cwd?: string }; result: McpServers };
	/** Switch a server of `mcp.json` on or off, or change its exposure: in the file that defines it, or with `inProject` in the project's as an override. */
	"global.setMcpServer": {
		params: { name: string; cwd?: string; enabled?: boolean; exposure?: McpExposure; inProject: boolean };
		result: null;
	};
	"global.resources": { params: { cwd: string }; result: FolderResources };
	/**
	 * pi's changelog, newest first; `unseen` is the part above the version pi last showed (`lastChangelogVersion`),
	 * and `recorded` is false when no such version is saved yet, where pi saves its own and shows nothing.
	 */
	"global.changelog": { params: null; result: { markdown: string; unseen: string | undefined; recorded: boolean } };
	/** `global.changelog` without the whole text, which is long: what a page asks as it starts. */
	"global.changelogUnseen": { params: null; result: { unseen: string | undefined; recorded: boolean } };

	"away.state": { params: null; result: AwayState };
	"away.set": { params: Partial<AwaySettings>; result: null };
	/** Let the paired phones in; `battery` keeps this Mac awake for them on battery this once. */
	"phone.allow": { params: { battery: boolean }; result: null };
	"phone.end": { params: null; result: null };
	/** A link that pairs the first phone that opens it, until `until`. */
	"phone.pair": { params: null; result: { link: string; until: number } };
	"phone.forget": { params: { id: string }; result: null };

	/** The names of the folders in a folder, hidden ones last, for the folder picker. `~` is the person's home. */
	"fs.folders": { params: { path: string }; result: { path: string; parent: string | undefined; folders: string[] } };
	/** Files and folders under `cwd` matching what was typed after `@`, best first, as paths from `cwd`. */
	"fs.find": { params: { cwd: string; query: string }; result: { path: string; folder: boolean }[] };
	/** Folders the person worked in lately, newest first. */
	"fs.recentFolders": { params: null; result: string[] };
	/**
	 * Open a document, a `.json` or `.html` file, with the application this machine opens its kind with. The person's
	 * `keybindings.json` is made first if it isn't there.
	 */
	"fs.open": { params: { path: string }; result: null };

	/** The repository holding folder `cwd` as git reads it now: its branch, its base and its revisions. */
	"git.stack": { params: { cwd: string }; result: StackRead };
	/** The files `range` changed in the repository at `root`; with `folder`, those under that folder of it alone. */
	"git.files": { params: { root: string; range: RevisionRange; folder?: string }; result: ChangedFiles };
	/**
	 * File `path`'s patch for `range` in the repository at `root`. `previous` is its path before a rename or a copy, as
	 * `git.files` answered it; with `full`, every line of the file is context.
	 */
	"git.patch": {
		params: { root: string; range: RevisionRange; path: string; previous?: string; full?: boolean };
		result: FilePatch;
	};

	/** Start a shell on a pty, as one of `session`'s terminals when it names one. */
	"pty.open": { params: { cwd: string; cols: number; rows: number; session?: string }; result: PtyInfo };
	/** A session's terminals, those that ended and weren't closed too, in the order they were opened. */
	"pty.list": { params: { session: string }; result: PtyInfo[] };
	/** Follow a pty's output; answers what it wrote so far. */
	"pty.attach": { params: { id: string }; result: { data: string; exited: number | undefined } };
	/** The page took so many more characters of `pty.data`, over all terminals: their programs wait for one far behind. */
	"pty.taken": { params: { chars: number }; result: null };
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
	"away.changed": AwayState;
	/** A terminal of `session` opened or was closed: list them again. */
	"pty.changed": { session: string };
	"pty.data": { id: string; data: string };
	"pty.exit": { id: string; code: number };
}
