// One open session: pi's runtime, the main conversation the page follows, and the state beside its entries.
//
// The host forwards every event of pi's session, announces every entry the session gains, and keeps `state` current at
// the points where it can change. When pi replaces the session (a fork, a switch) the host binds to the new one and
// tells the page to start over from a fresh snapshot.

import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync } from "node:fs";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import {
	type AgentSession,
	type AgentSessionEvent,
	type AgentSessionRuntime,
	DEFAULT_MAX_BYTES,
	type ExtensionFactory,
	getAgentDir,
	SettingsManager,
} from "@earendil-works/pi-coding-agent";
import type { FromHost, HostAnswer, HostAsks, HostStart } from "../protocol/host.ts";
import type { Events, SessionMethods, SessionSummary } from "../protocol/methods.ts";
import type {
	Activity,
	ConversationId,
	Diagnostic,
	RunningCommand,
	RunningToolCall,
	SessionEvent,
	SessionSnapshot,
	SessionState,
	UiResponse,
} from "../protocol/session.ts";
import type { Request, Response } from "../protocol/wire.ts";
import { equal } from "./equal.ts";
import { toStateEvent, toWireEvent, WrittenArgs } from "./events.ts";
import { features } from "./extensions/index.ts";
import type {
	Changed,
	Conversation,
	ConversationSource,
	EventBody,
	HostContext,
	SessionHandlers,
	UiQuestion,
} from "./feature.ts";
import { updateModels } from "./find-model.ts";
import { watchBranch } from "./git.ts";
import { Held, type HeldMessage } from "./held.ts";
import { ownMethods } from "./methods.ts";
import { OtherWriter } from "./other-writer.ts";
import { applyHttpSettings } from "./pi-internal.ts";
import { type QueueKind, removeQueued } from "./queue.ts";
import { Requests } from "./requests.ts";
import { createRuntime } from "./runtime.ts";
import { emptyState, toWireEntry } from "./snapshot.ts";
import { readCommands, readModel, readScope, readSettings, readShortcuts, readTools } from "./state.ts";
import { followTheme } from "./theme.ts";
import { Trust } from "./trust.ts";
import { createUi, type Ui } from "./ui.ts";

/** How long a host nobody watches waits, with nothing to do, before it asks to be stopped. */
const IDLE_AFTER = 5 * 60_000;

const AT_REST: Activity = {
	running: false,
	compacting: undefined,
	summarizingBranch: false,
	retry: undefined,
	bash: undefined,
};

/** The id of the request being answered, for what happens on its behalf. */
const answering = new AsyncLocalStorage<number>();

const WRITTEN_ELSEWHERE =
	"This session is also open somewhere else: in pi in a terminal, or in another pi-gui. Each writes to the same file without seeing what the other adds, so the conversation can split in two. Close it in one of them.";

const folderGone = (folder: string, instead: string) =>
	`This session's folder no longer exists: ${folder}. The agent works in ${instead} instead.`;

/** Messages that were queued: pi's two queues as texts. */
type Queue = SessionState["queue"];

/** The host of one session. */
export class Host implements HostContext {
	readonly state: SessionState = emptyState();
	/** What extensions reach through `ctx.ui`. */
	readonly ui: Ui = createUi(this);

	private readonly send: (message: FromHost) => void;
	private readonly exit: () => void;
	private readonly trust = new Trust(getAgentDir());
	private readonly requests = new Requests(
		(event) => this.emit(event),
		() => this.report(),
	);
	private readonly conversations = new Map<ConversationId, ConversationSource>();
	/** What the server was asked and hasn't answered, by the question's id. */
	private readonly asked = new Map<number, PromiseWithResolvers<HostAsks[keyof HostAsks]["result"]>>();
	private lastAsked = 0;
	private readonly held = new Held();
	/** The tool calls running now, by call id. */
	private readonly toolCalls = new Map<string, RunningToolCall>();
	private readonly writtenArgs = new WrittenArgs();
	/** The person's `!` commands, oldest first: a snapshot carries each until its entry does. */
	private bash: RunningCommand[] = [];
	private readonly handlers: Partial<SessionHandlers>;
	private started: AgentSessionRuntime | undefined;
	private ready = false;
	private sessionId = "";
	private seq = 0;
	/** The entries of the session the page has been told about. */
	private announced = 0;
	/** Whether the session's file exists yet: pi writes it with the first message. */
	private written = false;
	private otherWriter = new OtherWriter(undefined, 0);
	private flushing = false;
	private snapshotDue = false;
	/** Whether the last run ended in an error. */
	private failed = false;
	private watched = true;
	/** A subagent's host: nobody is there to answer it. */
	private unattended = false;
	/** Ends the trust question while it stands. */
	private trustQuestion: AbortController | undefined;
	private reloadDue = false;
	private reported: Partial<SessionSummary> = {};
	private idleTimer: NodeJS.Timeout | undefined;
	private unsubscribe: (() => void) | undefined;
	private unwatchBranch: (() => void) | undefined;

	/** `send` reaches the server; `exit` ends the process once an extension asks for that. */
	constructor(send: (message: FromHost) => void, exit: () => void) {
		this.send = send;
		this.exit = exit;
		this.handlers = Object.assign(ownMethods(this), ...features.map((feature) => feature.methods?.(this)));
	}

	/** Create the session `start` asks for, bind to it, and say that it is ready. */
	async start(start: HostStart): Promise<void> {
		if (start.kind === "subagent") {
			this.unattended = true;
			if (start.trusted !== undefined) this.trust.assume(start.cwd, start.trusted);
		}
		// As under pi's subagents, extensions and the programs a session starts can tell how deep below the person's
		// session they are. That is 0 here whatever the server itself was started from.
		const depth = start.kind === "subagent" ? start.depth : 0;
		process.env.PI_SUBAGENT_DEPTH = String(depth);
		if (depth > 0) process.env.PI_SUBAGENT = "1";
		else delete process.env.PI_SUBAGENT;
		// The person's own settings first: making the session already asks model catalogs and MCP servers.
		applyHttpSettings(SettingsManager.create(process.cwd(), getAgentDir(), { projectTrusted: false }));
		this.started = await createRuntime(start, {
			agentDir: getAgentDir(),
			trust: this.trust,
			extensions: [this.listen, ...features.map((feature) => feature.extension(this))],
		});
		this.started.setRebindSession(async (session) => {
			this.post({ type: "replaced", to: session.sessionId, request: answering.getStore() });
			await this.bind();
			this.pushSnapshot();
		});
		// Said first and as an error: whatever the agent does next, it does in a folder the person didn't choose.
		const recorded = this.session.sessionManager.getHeader()?.cwd;
		if (start.kind === "open" && recorded && !existsSync(recorded)) {
			this.diagnose([{ level: "error", message: folderGone(recorded, this.runtime.cwd), detail: undefined }]);
		}
		await this.bind();
		this.ready = true;
		this.send({ type: "ready", session: this.sessionId, file: this.file, cwd: this.runtime.cwd });
		this.report();
	}

	get runtime(): AgentSessionRuntime {
		if (!this.started) throw new Error("The session hasn't started.");
		return this.started;
	}

	get session(): AgentSession {
		return this.runtime.session;
	}

	/** The session's file once pi has written it. */
	get file(): string | undefined {
		return this.written ? this.session.sessionFile : undefined;
	}

	// What pi tells only extensions.
	private readonly listen: ExtensionFactory = (pi) => {
		pi.on("model_select", () => this.patchState(readModel(this.session)));
	};

	private async bind(): Promise<void> {
		const session = this.session;
		this.unsubscribe?.();
		this.unwatchBranch?.();
		this.ui.reset();
		this.sessionId = session.sessionId;
		this.announced = session.sessionManager.getEntryCount();
		this.written = session.sessionFile !== undefined && existsSync(session.sessionFile);
		this.otherWriter = new OtherWriter(session.sessionFile, this.announced);
		this.failed = false;
		this.held.clear();
		this.toolCalls.clear();
		this.writtenArgs.clear();
		this.bash = [];
		followTheme(session);
		applyHttpSettings(session.settingsManager);
		// Subscribed first, so that what extensions do as the session starts reaches the page.
		this.unsubscribe = session.subscribe((event) => this.onEvent(event));
		await session.bindExtensions({
			// Without a UI context extensions see no UI, as in pi's print mode: every question answers itself.
			...(this.unattended ? { mode: "json" as const } : { uiContext: this.ui.context, mode: "rpc" as const }),
			commandContextActions: {
				waitForIdle: () => session.waitForIdle(),
				newSession: (options) => this.runtime.newSession(options),
				fork: async (entryId, options) => ({ cancelled: (await this.runtime.fork(entryId, options)).cancelled }),
				navigateTree: async (targetId, options) => {
					const { cancelled } = await session.navigateTree(targetId, options);
					this.pushSnapshot();
					return { cancelled };
				},
				switchSession: (path, options) => this.runtime.switchSession(path, options),
				reload: () => this.reload(),
			},
			abortHandler: () => this.background(this.stop().then((queue) => this.restore(queue))),
			shutdownHandler: () => this.background(session.waitForIdle().then(this.exit)),
			onError: ({ extensionPath, event, error, stack }) =>
				this.diagnose([
					{ level: "error", message: `Extension "${extensionPath}" failed in ${event}: ${error}`, detail: stack },
				]),
		});
		this.unwatchBranch = watchBranch(this.runtime.cwd, (gitBranch) => this.patchState({ gitBranch }));
		this.sync();
		this.background(this.settleTrust());
	}

	/** Let work go on by itself; if it fails, the person is told. */
	private background(work: Promise<unknown>): void {
		work.catch((error: Error) => this.notify(error.message, "error"));
	}

	/** Read everything the session determines into the state. */
	private sync(): void {
		const session = this.session;
		this.patchState({
			name: session.sessionName,
			...readModel(session),
			...readSettings(session),
			scopedModels: readScope(session),
			// A `!` command goes on through a reload.
			activity: { ...AT_REST, bash: session.isBashRunning ? this.bash.at(-1)?.command : undefined },
			queue: this.queue(),
			stats: session.getSessionStats(),
			tools: readTools(session),
			commands: readCommands(session),
			shortcuts: readShortcuts(session),
			ui: this.ui.read(),
			projectTrusted: session.settingsManager.isProjectTrusted(),
		});
		this.diagnose(
			this.runtime
				.takeUnreportedDiagnostics()
				.map(({ type, message }) => ({ level: type, message, detail: undefined })),
		);
	}

	/**
	 * Have the session's folder trusted as is decided now, which the person is asked when nobody has decided, and load
	 * or drop its resources when that changed. Runs as a session starts and whenever Settings or another session may
	 * have decided anew.
	 */
	private async settleTrust(): Promise<void> {
		const cwd = this.runtime.cwd;
		if (this.trustQuestion) {
			// The question stands. Answered elsewhere meanwhile, it is taken back, and what follows it below applies.
			if (this.trust.decided(cwd) !== undefined) this.trustQuestion.abort();
			return;
		}
		if (this.trust.decided(cwd) === undefined) {
			const question = new AbortController();
			this.trustQuestion = question;
			const saved = await this.trust
				.ask(cwd, (asked) => this.ask(asked, { signal: question.signal }))
				.finally(() => {
					this.trustQuestion = undefined;
				});
			// The other sessions of the folder may be asking the same.
			if (saved) this.announce("settings");
			// The session may have moved to another folder while the question stood.
			if (this.runtime.cwd !== cwd) return this.settleTrust();
		}
		const trusted = this.trust.decided(cwd) === true;
		if (trusted === this.session.settingsManager.isProjectTrusted()) return;
		await this.session.waitForIdle();
		if (this.runtime.cwd !== cwd) return;
		this.session.settingsManager.setProjectTrusted(trusted);
		await this.reload();
	}

	/** Reload settings, extensions and resources, as pi's `/reload` does. */
	async reload(): Promise<void> {
		await this.session.reload({
			beforeSessionStart: () => {
				this.ui.reset();
				followTheme(this.session);
			},
		});
		this.diagnose(
			this.session.resourceLoader.getExtensions().errors.map(({ path, error }) => ({
				level: "error",
				message: `Failed to load extension "${path}": ${error}`,
				detail: undefined,
			})),
		);
		this.sync();
		this.pushSnapshot();
	}

	reloadWhenIdle(): void {
		if (this.reloadDue) return;
		this.reloadDue = true;
		const reload = async () => {
			await this.session.waitForIdle();
			this.reloadDue = false;
			await this.reload();
		};
		this.background(reload());
	}

	/** pi's queues, followed by what the host holds for it. */
	private queue(): Queue {
		return {
			steering: [...this.session.getSteeringMessages(), ...this.held.texts("steer")],
			followUp: [...this.session.getFollowUpMessages(), ...this.held.texts("followUp")],
		};
	}

	/** Keep a message until the compaction or branch summary going on is over. */
	hold(message: HeldMessage): void {
		this.held.add(message);
		this.patchState({ queue: this.queue() });
	}

	/** Send what was held; `intoRetry` when a compaction is about to run the failed prompt again. */
	async release(intoRetry: boolean): Promise<void> {
		await this.held.release(this.session, intoRetry, (run) => this.background(run));
		this.patchState({ queue: this.queue() });
	}

	/** Empty the queue and answer what was in it. */
	takeQueue(): Queue {
		const queue = this.queue();
		this.session.clearQueue();
		this.held.clear();
		this.patchState({ queue: this.queue() });
		return queue;
	}

	/** Take one queued message out, found at `index` or else by its text: the queue may have moved on since. */
	removeQueued(kind: QueueKind, index: number, text: string): void {
		const queue = this.queue()[kind];
		const at = queue[index] === text ? index : queue.indexOf(text);
		if (at < 0) throw new Error("That message is no longer queued.");
		// pi's own come first, then what the host holds for it.
		const session = this.session;
		const own = (kind === "steering" ? session.getSteeringMessages() : session.getFollowUpMessages()).length;
		if (at < own) removeQueued(session, kind, at);
		else this.held.remove(kind === "steering" ? "steer" : "followUp", at - own);
		this.patchState({ queue: this.queue() });
	}

	/** Stop the run. What was queued is taken out first, or pi would go on to send it. */
	async stop(): Promise<Queue> {
		const queue = this.takeQueue();
		await this.session.abort();
		return queue;
	}

	/** Put messages that were queued back into the composer, where no page asked for the stop and gets them as its answer. */
	restore(queue: Queue): void {
		const text = [...queue.steering, ...queue.followUp].join("\n\n");
		if (text) this.emit({ type: "editor", op: "front", text });
	}

	patchState(patch: Partial<SessionState>): void {
		const changed: Partial<SessionState> = Object.fromEntries(
			Object.entries(patch).filter(([key, value]) => !equal(this.state[key as keyof SessionState], value)),
		);
		if (Object.keys(changed).length === 0) return;
		Object.assign(this.state, changed);
		this.emit(toStateEvent(changed));
		if ("scopedModels" in changed || "autoCompaction" in changed) {
			for (const conversation of this.conversations.values()) conversation.settingsChanged?.();
		}
		this.report();
	}

	/** Change part of what the agent is doing. */
	setActivity(patch: Partial<Activity>): void {
		this.patchState({ activity: { ...this.state.activity, ...patch } });
	}

	/** The person's `!` command `command` starts. */
	startBash(command: string): RunningCommand {
		const running = { command, output: "" };
		this.bash.push(running);
		this.setActivity({ bash: command });
		return running;
	}

	/** `command` failed to run: it never becomes an entry, so the page is told that nothing waits for one. */
	dropBash(command: RunningCommand): void {
		this.bash = this.bash.filter((each) => each !== command);
		this.pushSnapshot();
	}

	/** Add lines for the person to read; one that is already there is not repeated. */
	private diagnose(diagnostics: Omit<Diagnostic, "at">[]): void {
		const known = this.state.diagnostics;
		const fresh = diagnostics.filter((each) => !known.some((other) => other.message === each.message));
		const at = Date.now();
		if (fresh.length > 0) this.patchState({ diagnostics: [...known, ...fresh.map((each) => ({ ...each, at }))] });
	}

	emit(event: EventBody): void {
		this.push({ conversation: "main", seq: ++this.seq, ...event } as SessionEvent);
	}

	private push(data: Events["session.event"]): void {
		this.post({ type: "push", push: { event: "session.event", session: this.sessionId, data } });
	}

	/** Send to the server. Nothing goes out before the session is ready: a page starts from a snapshot taken after. */
	private post(message: FromHost): void {
		if (this.ready) this.send(message);
	}

	open(id: Exclude<ConversationId, "main">, source: ConversationSource): Conversation {
		this.conversations.set(id, source);
		const conversation = {
			seq: 0,
			emit: (event: EventBody) => this.push({ conversation: id, seq: ++conversation.seq, ...event } as SessionEvent),
			close: () => void this.conversations.delete(id),
		};
		return conversation;
	}

	/** What a feature answers for the conversation `id`. */
	conversation(id: ConversationId): ConversationSource {
		const source = this.conversations.get(id);
		if (!source) throw new Error("That conversation isn't open.");
		return source;
	}

	ask(question: UiQuestion, options?: { signal?: AbortSignal; timeout?: number }): Promise<UiResponse> {
		if (this.unattended) return Promise.resolve({ kind: "cancelled" });
		return this.requests.ask(question, options);
	}

	/** The person's answer to an open request. */
	respond(id: string, response: UiResponse): void {
		this.requests.respond(id, response);
	}

	notify(message: string, level: "info" | "warning" | "error" = "info"): void {
		this.emit({ type: "notify", level, message });
	}

	/** The main conversation as it is now. */
	snapshot(): SessionSnapshot {
		const session = this.session;
		const manager = session.sessionManager;
		// Entries that came without an event, and tools of MCP servers that connected since, are caught up on first.
		this.flush();
		this.lookForOtherWriter();
		this.patchState({ tools: readTools(session) });
		const streaming = session.state.streamingMessage;
		return {
			sessionId: session.sessionId,
			conversation: "main",
			file: this.file,
			cwd: manager.getCwd(),
			header: manager.getHeader() ?? undefined,
			entries: manager.getEntries().map(toWireEntry),
			leafId: manager.getLeafId(),
			state: this.state,
			streaming: streaming?.role === "assistant" ? streaming : undefined,
			streamingArgs: this.writtenArgs.read(),
			toolCalls: [...this.toolCalls.values()],
			// One that ends during a run becomes an entry only after it.
			bash: this.bash,
			requests: this.requests.list(),
			seq: this.seq,
			live: true,
		};
	}

	/** Have the page start over from a fresh snapshot, once what is going on right now is done. */
	pushSnapshot(): void {
		this.snapshotDue = true;
		this.touch();
	}

	/** A subagent's whole run: its page starts from a snapshot, the prompt runs, and what it left is announced. */
	async runOnce(prompt: string): Promise<void> {
		this.pushSnapshot();
		await this.session.prompt(prompt);
		await new Promise((resolve) => setImmediate(resolve));
	}

	/** Answer one request of the page. */
	async request(request: Request<keyof SessionMethods>): Promise<Response<keyof SessionMethods>> {
		const handler = this.handlers[request.method] as ((params: unknown) => unknown) | undefined;
		try {
			if (!handler) throw new Error("Not available.");
			const result = await answering.run(request.id, () => handler(request.params));
			return { id: request.id, ok: true, result: result as never };
		} catch (error) {
			return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
		} finally {
			this.touch();
		}
	}

	/** Something outside this host changed pi's settings, sign-ins or models. */
	async changed(what: Changed): Promise<void> {
		const session = this.session;
		switch (what) {
			case "settings":
				await session.settingsManager.reload();
				followTheme(session);
				applyHttpSettings(session.settingsManager);
				// The agent keeps its own copy of these three; pi's `/settings` sets it along with the setting.
				session.agent.steeringMode = session.settingsManager.getSteeringMode();
				session.agent.followUpMode = session.settingsManager.getFollowUpMode();
				session.agent.transport = session.settingsManager.getTransport();
				// Skill commands are listed by a setting.
				this.patchState({ ...readSettings(session), commands: readCommands(session) });
				// Trust decisions are announced as settings: one may have been made elsewhere for this folder.
				this.background(this.settleTrust());
				break;
			case "auth":
			case "models": {
				await session.modelRuntime.refresh({ allowNetwork: false });
				// A session without a model takes the saved default once it can be used: after a sign-in, as in pi.
				await session.settingsManager.reload();
				const { settingsManager, modelRuntime } = session;
				const saved = modelRuntime
					.getAvailableSnapshot()
					.find(
						({ provider, id }) =>
							provider === settingsManager.getDefaultProvider() && id === settingsManager.getDefaultModel(),
					);
				if (saved && (!session.model || session.model.provider === "unknown")) await session.setModel(saved);
				updateModels(session);
				this.patchState({
					...readModel(session),
					scopedModels: readScope(session),
					// The context's use is measured against the model's window.
					stats: session.getSessionStats(),
				});
				break;
			}
			case "keybindings":
				// Read when they are next needed.
				break;
			case "mcp":
				// The session's MCP feature compares `mcp.json` with what it runs with (extensions/mcp).
				break;
		}
		for (const feature of features) feature.changed?.(this, what);
	}

	announce(what: Changed): void {
		// pi writes a setting a moment after it is set, and whoever hears of the change reads the file.
		this.background(this.session.settingsManager.flush().then(() => this.post({ type: "changed", what })));
	}

	askServer<M extends keyof HostAsks>(method: M, params: HostAsks[M]["params"]): Promise<HostAsks[M]["result"]> {
		// Its parent is another host, which holds nothing of the kind.
		if (this.unattended) return Promise.reject(new Error("Not available to a subagent."));
		const id = ++this.lastAsked;
		const answer = Promise.withResolvers<HostAsks[keyof HostAsks]["result"]>();
		this.asked.set(id, answer);
		this.send({ type: "ask", id, method, params });
		return answer.promise as Promise<HostAsks[M]["result"]>;
	}

	/** The server's answer to what `askServer` asked. */
	answered(answer: HostAnswer): void {
		const asked = this.asked.get(answer.id);
		this.asked.delete(answer.id);
		if (answer.ok) asked?.resolve(answer.result);
		else asked?.reject(new Error(answer.error));
	}

	/** Whether a page follows the session. */
	setWatched(watched: boolean): void {
		this.watched = watched;
		this.report();
	}

	/** End the session: stop its run, let extensions shut down, and wait for sign-ins being saved. */
	async dispose(): Promise<void> {
		clearTimeout(this.idleTimer);
		this.unsubscribe?.();
		this.unwatchBranch?.();
		this.ui.reset();
		// An extension waiting for an answer would keep its run from ending.
		this.requests.cancelAll();
		await this.started?.dispose();
		// A subagent's parent counts what it used from its entries, and its end adds some: the usage of agents it stopped.
		if (this.unattended && this.ready) this.flush();
	}

	private onEvent(event: AgentSessionEvent): void {
		// Entries are announced by `flush`, every one of them, so pi's own announcements of some are left out.
		if (event.type !== "entry_appended") this.emit({ type: "agent", event: toWireEvent(event) });
		this.writtenArgs.hear(event);
		switch (event.type) {
			case "agent_start":
				this.failed = false;
				this.setActivity({ running: true });
				this.patchState({ tools: readTools(this.session) });
				break;
			case "agent_settled":
				this.setActivity({ running: false, retry: undefined });
				this.patchState({ tools: readTools(this.session), stats: this.session.getSessionStats() });
				break;
			case "turn_end":
				this.patchState({ tools: readTools(this.session) });
				break;
			case "message_end":
				if (event.message.role === "assistant")
					this.failed = (event.message as AssistantMessage).stopReason === "error";
				break;
			case "tool_execution_start":
				this.toolCalls.set(event.toolCallId, {
					toolCallId: event.toolCallId,
					toolName: event.toolName,
					args: event.args,
					partialResult: undefined,
					parentToolCallId: event.parentToolCallId,
					startedAt: Date.now(),
				});
				break;
			case "tool_execution_update": {
				const call = this.toolCalls.get(event.toolCallId);
				if (call) call.partialResult = event.partialResult;
				break;
			}
			case "tool_execution_end":
				this.toolCalls.delete(event.toolCallId);
				break;
			case "bash_execution_update": {
				const command = this.bash.at(-1);
				// Of a command that writes on and on only the end is kept, as in its entry.
				if (command) command.output = (command.output + event.delta).slice(-DEFAULT_MAX_BYTES);
				break;
			}
			case "queue_update":
				this.patchState({ queue: this.queue() });
				break;
			case "compaction_start":
				this.setActivity({ compacting: event.reason });
				break;
			case "compaction_end":
				this.setActivity({ compacting: undefined, retry: undefined });
				if (event.result) this.pushSnapshot();
				this.background(this.release(event.willRetry));
				break;
			case "auto_retry_start":
			case "summarization_retry_scheduled":
				this.setActivity({
					retry: {
						attempt: event.attempt,
						maxAttempts: event.maxAttempts,
						until: Date.now() + event.delayMs,
						error: event.errorMessage,
					},
				});
				break;
			case "auto_retry_end":
			case "summarization_retry_attempt_start":
			case "summarization_retry_finished":
				this.setActivity({ retry: undefined });
				break;
			case "session_info_changed":
				this.patchState({ name: event.name });
				break;
			case "thinking_level_changed":
				this.patchState(readModel(this.session));
				break;
		}
		this.touch();
	}

	/** Catch up, right after what runs now, on what the session did without telling. */
	private touch(): void {
		if (this.flushing) return;
		this.flushing = true;
		// A microtask: pi appends a message's entry right after the event that ends the message.
		queueMicrotask(() => {
			this.flushing = false;
			this.flush();
		});
	}

	private flush(): void {
		const session = this.session;
		const manager = session.sessionManager;
		const count = manager.getEntryCount();
		if (count !== this.announced) {
			for (const entry of manager.getEntries().slice(this.announced)) {
				this.emit({ type: "agent", event: { type: "entry_appended", entry: toWireEntry(entry) } });
				if (entry.type === "message" && entry.message.role === "bashExecution") {
					const { command } = entry.message;
					const at = this.bash.findIndex((each) => each.command === command);
					if (at >= 0) this.bash.splice(at, 1);
				}
			}
			this.announced = count;
			this.written ||= session.sessionFile !== undefined && existsSync(session.sessionFile);
			this.lookForOtherWriter();
			this.patchState({ stats: session.getSessionStats(), ...readModel(session) });
			this.report();
		}
		if (this.snapshotDue) {
			this.snapshotDue = false;
			this.emit({ type: "snapshot", snapshot: this.snapshot() });
		}
	}

	/** Say, once, that the session's file is written to from elsewhere too. Looked for when the session writes and when a page opens it. */
	private lookForOtherWriter(): void {
		const { sessionFile, sessionManager } = this.session;
		if (this.otherWriter.wrote(sessionFile, sessionManager.getEntryCount()))
			this.diagnose([{ level: "warning", message: WRITTEN_ELSEWHERE, detail: undefined }]);
	}

	private status(): NonNullable<SessionSummary["status"]> {
		const { running, compacting, summarizingBranch, bash } = this.state.activity;
		if (this.requests.list().length > 0) return "waiting";
		if (running || compacting || summarizingBranch || bash) return "working";
		return this.failed ? "failed" : "idle";
	}

	/** Tell the server what its index shows of the session when that changed, and stop when nobody needs the host. */
	private report(): void {
		if (!this.ready) return;
		const session = this.session;
		const status = this.status();
		const summary: Partial<SessionSummary> = {
			id: session.sessionId,
			name: this.state.name,
			status,
			file: this.file,
		};
		if (!equal(summary, this.reported)) {
			const header = session.sessionManager.getHeader();
			const first = this.file !== this.reported.file && {
				// The folder its file names, also where that is gone and the session runs in another: the row stays put.
				cwd: header?.cwd || this.runtime.cwd,
				createdAt: header ? Date.parse(header.timestamp) : Date.now(),
				parentFile: header?.parentSession,
				firstMessage: session.getUserMessagesForForking()[0]?.text,
			};
			this.reported = summary;
			this.post({ type: "summary", summary: { ...summary, ...first, id: session.sessionId } });
		}

		const busy =
			status === "working" ||
			status === "waiting" ||
			this.state.kernel.tasks.length > 0 ||
			this.state.subagents.some((agent) => agent.status === "running") ||
			this.state.side.busy;
		if (this.watched || busy) {
			clearTimeout(this.idleTimer);
			this.idleTimer = undefined;
		} else {
			this.idleTimer ??= setTimeout(() => this.post({ type: "idle" }), IDLE_AFTER);
		}
	}
}
