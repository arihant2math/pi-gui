// The side chat of a session: a second conversation that knows what the main one knows and never interrupts it.
//
// The rules are pi-btw's (see `thread.ts`). A question runs in a side session of its own, seeded with the main
// conversation's current branch and the thread so far; questions run one after another. Every finished exchange is
// written into the main session's file, where the model of the main conversation never sees it. A hand-over sends the
// thread, or a summary of it, to the main conversation as a message of the person's, then starts the thread over; it
// takes its turn among the questions.
//
// One thing differs: pi-btw seeds a side session when its overlay opens and keeps it until the overlay is dismissed.
// A pane has no such moment, so a question is asked of a fresh side session whenever the main conversation has moved
// on since the last one was seeded.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import {
	type Api,
	type AssistantMessage,
	clampThinkingLevel,
	getSupportedThinkingLevels,
	type Model,
	type ToolResultMessage,
} from "@earendil-works/pi-ai";
import type {
	AgentSession,
	AgentSessionEvent,
	ExtensionFactory,
	SessionEntry,
	SessionManager,
} from "@earendil-works/pi-coding-agent";
import type { ImageInput, SessionMethods } from "../../../protocol/methods.ts";
import type {
	RunningToolCall,
	SessionSnapshot,
	SessionState,
	SideChatState,
	SideMode,
} from "../../../protocol/session.ts";
import { equal } from "../../equal.ts";
import { toStateEvent, toWireEvent, WrittenArgs } from "../../events.ts";
import type { Conversation, EventBody, HostContext } from "../../feature.ts";
import { findModel } from "../../find-model.ts";
import { emptyState, statsOf } from "../../snapshot.ts";
import { modelRef } from "../../state.ts";
import { createChild, SIDE_PROMPT, SUMMARY_PROMPT, TOOLS } from "./child.ts";
import {
	answerOf,
	ENTRY,
	type Exchange,
	formatThread,
	handoffMessage,
	isNote,
	MODEL_OVERRIDE,
	type ModelOverride,
	RESET,
	type Reset,
	restore,
	resultOf,
	seedMessages,
	shownEntries,
	THINKING_OVERRIDE,
	type ThinkingOverride,
	turnsOf,
	turnsOfThread,
} from "./thread.ts";

/** A side session and what the side chat remembers of it. */
interface Child {
	session: AgentSession;
	model: Model<Api>;
	thinkingLevel: ThinkingLevel;
	/** What of the main conversation it was seeded with (`contextOf`, and `callEvents` then). */
	context: string | null;
	/** Where the thread's own messages begin among the session's. */
	threadStart: number;
	/** How many entries of its session the transcript has taken. */
	taken: number;
	/** The tool calls running now, by call id. */
	toolCalls: Map<string, RunningToolCall>;
	writtenArgs: WrittenArgs;
	unsubscribe(): void;
}

/** A question waiting for the one before it. */
interface Waiting {
	text: string;
}

type Prompted = SessionMethods["session.prompt"]["result"];

function notice(error: Error): EventBody {
	return { type: "notify", level: "error", message: error.message };
}

/** What a model reads of a branch: the last entry on it that isn't an extension's own note to itself. */
function contextOf(manager: SessionManager): string | null {
	return manager.getBranch().findLast((entry) => entry.type !== "custom")?.id ?? null;
}

/** The side chat of the session `host` holds. */
export class SideChat {
	private readonly host: HostContext;
	private readonly conversation: Conversation;
	private state: SessionState = emptyState();
	private mode: SideMode = "contextual";
	private thread: Exchange[] = [];
	private model: Model<Api> | undefined;
	private thinkingLevel: ThinkingLevel | undefined;
	/** The transcript the page shows: the thread's messages alone, one after another. */
	private entries: SessionEntry[] = [];
	private child: Child | undefined;
	private waiting: Waiting[] = [];
	/** What was asked for and is not over: the questions, running or waiting, and a hand-over. */
	private asked = 0;
	private turns: Promise<unknown> = Promise.resolve();
	/** The session writing a hand-over's summary now. */
	private summary: AgentSession | undefined;
	/** Raised when the thread starts over: what was under way for the old one stops counting. */
	private generation = 0;
	/** The system prompt the main conversation's model last saw; pi adds to it per turn. */
	private systemPrompt: string | undefined;
	/** The calls the main conversation's turn has begun, by id, each with its result as far as it is known. */
	private begun = new Map<string, ToolResultMessage>();
	/** How often one of them began or ended: a side session seeded before that no longer knows how they stand. */
	private callEvents = 0;

	constructor(host: HostContext) {
		this.host = host;
		this.conversation = host.open("side", {
			snapshot: () => this.snapshot(),
			prompt: (text, images) => this.prompt(text, images),
			abort: () => this.abort(),
			clearQueue: () => ({ steering: [], followUp: this.takeWaiting() }),
			removeQueued: (_kind, index, text) => this.removeWaiting(index, text),
			setModel: (provider, id) => this.setModel(provider, id),
			cycleModel: (direction) => this.cycleModel(direction),
			setThinkingLevel: (level) => this.setThinkingLevel(level),
			// Also how it first hears of them: the host reads them only after `session_start`.
			settingsChanged: () => this.sync(),
		});
	}

	/** What the side chat needs of pi's extension events. */
	readonly extension: ExtensionFactory = (pi) => {
		// Notes pi-btw saved into the transcript are for the person, not for the model.
		pi.on("context", (event) => ({ messages: event.messages.filter((message) => !isNote(message)) }));
		pi.on("turn_start", (_event, ctx) => {
			this.systemPrompt = ctx.getSystemPrompt();
			this.begun.clear();
		});
		pi.on("tool_execution_start", ({ toolCallId: id, toolName: name, parentToolCallId }) => {
			// A call another call made is in no message.
			if (parentToolCallId) return;
			// Worded as a remark on the call: a model takes a bare "still running" for something the tool once said.
			const running = "[This call is running right now, while the user asks. Its result comes when it ends.]";
			this.begun.set(id, resultOf({ id, name }, running));
			this.callEvents++;
		});
		pi.on("tool_execution_end", ({ toolCallId: id, toolName: name, parentToolCallId, result, isError }) => {
			if (parentToolCallId) return;
			// An extension's tool may answer without content.
			this.begun.set(
				id,
				resultOf({ id, name }, { content: result.content ?? [], details: result.details, isError }),
			);
			this.callEvents++;
		});
		pi.on("session_start", () => {
			this.systemPrompt = undefined;
			this.restore();
		});
		pi.on("session_tree", () => this.restore());
		pi.on("session_shutdown", () => this.startOver());
		pi.on("model_select", () => this.sync());
		pi.on("thinking_level_select", () => this.sync());
	};

	/** The thread of the main session's current branch, read from its entries. */
	private restore(): void {
		this.startOver();
		const session = this.host.session;
		const restored = restore(session.sessionManager.getBranch());
		this.mode = restored.mode;
		this.thread = restored.thread.map(({ exchange }) => exchange);
		// A model pi no longer knows is dropped.
		this.model = restored.model && session.modelRuntime.getModel(restored.model.provider, restored.model.id);
		this.thinkingLevel = restored.thinkingLevel;
		for (const { id, exchange } of restored.thread) {
			this.entries.push(...shownEntries(id, exchange, this.entries.at(-1)?.id ?? null));
		}
		this.changed();
	}

	/** Forget the thread: stop what runs for it, drop what waits, empty the transcript. Nothing is written. */
	private startOver(): void {
		this.generation++;
		this.retire();
		this.summary?.abort().catch(() => {});
		this.waiting = [];
		this.thread = [];
		this.entries = [];
	}

	/** Let the side session go; the next question is asked of a new one. */
	private retire(): void {
		const child = this.child;
		if (!child) return;
		this.child = undefined;
		child.unsubscribe();
		// Stopped first: a session disposed in the middle of a run never ends it.
		child.session
			.abort()
			.catch(() => {})
			.finally(() => child.session.dispose());
	}

	/** The model and thinking level a question is asked with: the side chat's own, else the main conversation's. */
	private settings(): { model: Model<Api> | undefined; thinkingLevel: ThinkingLevel } {
		const main = this.host.session;
		// Its own model without a sign-in falls back to the main one, as in pi-btw.
		const own = this.model && main.modelRuntime.hasConfiguredAuth(this.model.provider) ? this.model : undefined;
		return { model: own ?? main.model, thinkingLevel: this.thinkingLevel ?? main.thinkingLevel };
	}

	private read(): SessionState {
		const { model, thinkingLevel } = this.settings();
		const session = this.child?.session;
		const empty = emptyState();
		// The settings are the session's; whether its folder is trusted is the main conversation's to say, once.
		const { scopedModels, autoCompaction } = this.host.state;
		return {
			...empty,
			scopedModels,
			autoCompaction,
			projectTrusted: true,
			model: model && modelRef(model),
			thinkingLevel: model ? clampThinkingLevel(model, thinkingLevel) : thinkingLevel,
			thinkingLevels: model ? getSupportedThinkingLevels(model) : [],
			activity: { ...empty.activity, running: this.summary !== undefined || (session?.isStreaming ?? false) },
			queue: { steering: [], followUp: this.waiting.map((each) => each.text) },
			// The thread's alone: the side session's own count the main conversation it was seeded with.
			stats: {
				...statsOf(this.entries, this.host.session.sessionId, undefined),
				contextUsage: session?.getContextUsage(),
			},
			side: this.side(),
		};
	}

	private side(): SideChatState {
		return { mode: this.mode, busy: this.asked > 0 };
	}

	/** Tell the page what of the state changed, in the side chat's own state and in the main conversation's. */
	private sync(): void {
		const next = this.read();
		const changed = Object.fromEntries(
			Object.entries(next).filter(([key, value]) => !equal(this.state[key as keyof SessionState], value)),
		);
		this.state = next;
		if (Object.keys(changed).length > 0) this.conversation.emit(toStateEvent(changed));
		this.host.patchState({ side: next.side });
	}

	/** The transcript changed in a way no event describes: the page starts over from a snapshot. */
	private changed(): void {
		this.sync();
		this.conversation.emit({ type: "snapshot", snapshot: this.snapshot() });
	}

	private snapshot(): SessionSnapshot {
		const session = this.host.session;
		const streaming = this.child?.session.state.streamingMessage;
		return {
			sessionId: session.sessionId,
			conversation: "side",
			file: undefined,
			cwd: this.host.runtime.cwd,
			header: undefined,
			entries: this.entries,
			leafId: this.entries.at(-1)?.id ?? null,
			state: this.state,
			streaming: streaming?.role === "assistant" ? streaming : undefined,
			streamingArgs: this.child?.writtenArgs.read(),
			toolCalls: [...(this.child?.toolCalls.values() ?? [])],
			requests: [],
			seq: this.conversation.seq,
			live: true,
		};
	}

	/** Ask a question. It runs at once, or waits for the one being answered. */
	private prompt(text: string, images: ImageInput[]): Promise<Prompted> {
		const queued = this.asked > 0;
		const waiting: Waiting = { text };
		if (queued) this.waiting.push(waiting);
		this.asked++;
		this.sync();
		return new Promise<Prompted>((resolve, reject) => {
			// A question that waits is answered now; one that runs at once, when pi takes or refuses it.
			if (queued) resolve({ disposition: "queued" });
			const turn = async () => {
				if (queued) {
					// Taken back, or the thread started over, while it waited.
					if (!this.waiting.includes(waiting)) return;
					this.waiting = this.waiting.filter((each) => each !== waiting);
					this.sync();
				}
				await this.ask(text, images, () => resolve({ disposition: "started" }));
			};
			this.turns = this.turns
				.then(turn)
				// Refused before it started: the page puts the question back. One that waited was answered long ago.
				.catch((error: Error) => (queued ? this.conversation.emit(notice(error)) : reject(error)))
				.then(() => {
					this.asked--;
					resolve({ disposition: "handled" });
					this.sync();
				});
		});
	}

	/** Run one question in the side session, and record the exchange once it is answered. */
	private async ask(text: string, images: ImageInput[], started: () => void): Promise<void> {
		const generation = this.generation;
		const child = await this.seeded();
		if (!child) return;
		await child.session.prompt(text, {
			images: images.length > 0 ? images.map((image) => ({ type: "image" as const, ...image })) : undefined,
			source: "extension",
			preflightResult: started,
		});
		if (generation !== this.generation) return;
		const response = child.session.state.messages.findLast((message) => message.role === "assistant");
		if (!response || response.stopReason === "aborted") return;
		if (response.stopReason === "error") {
			// A failed question is not part of the thread: the next one starts from what was recorded.
			if (this.child === child) this.retire();
			return;
		}
		const exchange: Exchange = {
			question: text,
			...answerOf(response as AssistantMessage),
			provider: child.model.provider,
			model: child.model.id,
			api: child.model.api,
			thinkingLevel: child.thinkingLevel,
			timestamp: Date.now(),
			usage: response.usage,
			workspaceIdentity: `local:${this.host.runtime.cwd}`,
		};
		this.thread.push(exchange);
		this.host.session.sessionManager.appendCustomEntry(ENTRY, exchange);
	}

	/**
	 * The side session a question is asked of: the one there is, while the main conversation and the side chat's
	 * settings stood still, else a new one. None when the thread started over while it was made.
	 */
	private async seeded(): Promise<Child | undefined> {
		const main = this.host.session;
		const { model, thinkingLevel } = this.settings();
		if (!model) throw new Error("No model is chosen.");
		const context = this.mode === "tangent" ? null : `${contextOf(main.sessionManager)} ${this.callEvents}`;
		const now = this.child;
		const same = now?.model.provider === model.provider && now.model.id === model.id;
		if (now && same && now.context === context && now.thinkingLevel === thinkingLevel) return now;
		this.retire();
		const { messages, threadStart } = seedMessages(
			main.sessionManager.buildSessionContext().messages,
			this.begun,
			this.thread,
			this.mode,
			model,
		);
		const generation = this.generation;
		const session = await createChild({
			main,
			cwd: this.host.runtime.cwd,
			systemPrompt: this.systemPrompt ?? main.systemPrompt,
			instructions: SIDE_PROMPT,
			model,
			thinkingLevel,
			tools: TOOLS[this.mode],
			messages,
		});
		if (generation !== this.generation) {
			session.dispose();
			return undefined;
		}
		const child: Child = {
			session,
			model,
			thinkingLevel,
			context,
			threadStart,
			taken: session.sessionManager.getEntryCount(),
			toolCalls: new Map(),
			writtenArgs: new WrittenArgs(),
			unsubscribe: session.subscribe((event) => this.onEvent(child, event)),
		};
		this.child = child;
		return child;
	}

	private onEvent(child: Child, event: AgentSessionEvent): void {
		if (this.child !== child) return;
		// Entries are announced by `take`, with their place in the thread's transcript.
		if (event.type !== "entry_appended") this.conversation.emit({ type: "agent", event: toWireEvent(event) });
		child.writtenArgs.hear(event);
		switch (event.type) {
			case "message_update":
				return;
			case "agent_start":
			case "agent_settled":
			case "turn_end":
				this.sync();
				break;
			case "tool_execution_start":
				child.toolCalls.set(event.toolCallId, {
					toolCallId: event.toolCallId,
					toolName: event.toolName,
					args: event.args,
					partialResult: undefined,
					parentToolCallId: event.parentToolCallId,
					startedAt: Date.now(),
				});
				break;
			case "tool_execution_update":
				child.toolCalls.set(event.toolCallId, {
					...(child.toolCalls.get(event.toolCallId) as RunningToolCall),
					partialResult: event.partialResult,
				});
				break;
			case "tool_execution_end":
				child.toolCalls.delete(event.toolCallId);
				break;
		}
		// pi appends a message's entry right after the event that ends the message.
		queueMicrotask(() => this.take(child));
	}

	/** Add the messages the side session gained to the transcript. */
	private take(child: Child): void {
		const manager = child.session.sessionManager;
		if (this.child !== child || manager.getEntryCount() === child.taken) return;
		for (const entry of manager.getEntries().slice(child.taken)) {
			if (entry.type !== "message") continue;
			const shown = { ...entry, parentId: this.entries.at(-1)?.id ?? null };
			this.entries.push(shown);
			this.conversation.emit({ type: "agent", event: { type: "entry_appended", entry: shown } });
		}
		child.taken = manager.getEntryCount();
	}

	/** Stop the answer or the summary being written, and give back the questions that waited. */
	private async abort(): Promise<void> {
		this.giveBack();
		await (this.summary ?? this.child?.session)?.abort();
	}

	/** Put the questions that waited back into the composer, in front of the draft as the main conversation's are. */
	private giveBack(): void {
		const text = this.takeWaiting().join("\n\n");
		if (text) this.conversation.emit({ type: "editor", op: "front", text });
	}

	/** Take every waiting question out and answer their texts. */
	private takeWaiting(): string[] {
		const texts = this.waiting.map((each) => each.text);
		this.waiting = [];
		this.sync();
		return texts;
	}

	/** Take one waiting question out, found at `index` or else by its text. */
	private removeWaiting(index: number, text: string): string {
		const at = this.waiting[index]?.text === text ? index : this.waiting.findIndex((each) => each.text === text);
		if (at < 0) throw new Error("That message is no longer queued.");
		this.waiting = this.waiting.toSpliced(at, 1);
		this.sync();
		return text;
	}

	/**
	 * Give the side chat a model of its own; the main conversation's model makes it follow that one again. The next
	 * question is asked with it; an answer being written goes on.
	 */
	private async setModel(provider: string, id: string): Promise<void> {
		const main = this.host.session;
		const model = await findModel(main, provider, id);
		const follows = main.model?.provider === provider && main.model.id === id;
		this.model = follows ? undefined : model;
		const data: ModelOverride = follows
			? { action: "clear", timestamp: Date.now() }
			: { action: "set", timestamp: Date.now(), provider, id, api: model.api };
		main.sessionManager.appendCustomEntry(MODEL_OVERRIDE, data);
		this.sync();
	}

	/** Go to the next or the previous of the models the main conversation cycles through, from the side chat's own. */
	private async cycleModel(
		direction: "forward" | "backward",
	): Promise<SessionMethods["session.cycleModel"]["result"]> {
		const { modelRuntime, scopedModels } = this.host.session;
		const available = modelRuntime.getAvailableSnapshot();
		const same = (a: Model<Api>, b: Model<Api> | undefined) => a.provider === b?.provider && a.id === b.id;
		const scoped = scopedModels.length > 0;
		const cycle: readonly { model: Model<Api>; thinkingLevel?: ThinkingLevel }[] = scoped
			? scopedModels.filter(({ model }) => available.some((each) => same(each, model)))
			: available.map((model) => ({ model }));
		const current = this.settings().model;
		const at = cycle.findIndex(({ model }) => same(model, current));
		// From a model that is not among them it goes to the first or the last, as in pi.
		const next = direction === "forward" ? cycle[(at + 1) % cycle.length] : cycle.at(at > 0 ? at - 1 : -1);
		if (!next || same(next.model, current)) return { changed: false, scoped };
		await this.setModel(next.model.provider, next.model.id);
		// The level pinned for a chosen model comes with it.
		if (next.thinkingLevel) this.setThinkingLevel(next.thinkingLevel);
		return { changed: true, scoped };
	}

	/** Give the side chat a thinking level of its own; the main conversation's level makes it follow that one again. */
	private setThinkingLevel(level: ThinkingLevel): void {
		const main = this.host.session;
		const follows = main.thinkingLevel === level;
		this.thinkingLevel = follows ? undefined : level;
		const data: ThinkingOverride = follows
			? { action: "clear", timestamp: Date.now() }
			: { action: "set", timestamp: Date.now(), thinkingLevel: level };
		main.sessionManager.appendCustomEntry(THINKING_OVERRIDE, data);
		this.sync();
	}

	/** Start the thread over in `mode`, and write that down. Questions that waited go back to the composer. */
	reset(mode: SideMode): void {
		this.giveBack();
		this.startOver();
		this.mode = mode;
		const data: Reset = { timestamp: Date.now(), mode };
		this.host.session.sessionManager.appendCustomEntry(RESET, data);
		this.changed();
	}

	/**
	 * Hand the thread, or a summary of it, to the main conversation as a message of the person's: at once, or after
	 * the run going on there. Then the thread starts over. It takes its turn: what was asked before it is part of what
	 * is handed over, and what is asked while it runs waits, and goes back to the composer with the thread it was for.
	 */
	handOff(instructions: string | undefined, summarize: boolean): Promise<void> {
		this.asked++;
		this.sync();
		const turn = this.turns
			.then(async () => {
				if (this.thread.length === 0) throw new Error("There is nothing to hand over yet.");
				const generation = this.generation;
				const child = this.child;
				// The side session holds every answer of a question; the recorded exchanges only its last.
				const held = child ? turnsOf(child.session.state.messages.slice(child.threadStart)) : [];
				const thread = formatThread(held.length > 0 ? held : turnsOfThread(this.thread));
				const body = summarize ? await this.summarize(thread) : thread;
				if (generation !== this.generation) throw new Error("The side chat started over meanwhile.");
				await this.send(handoffMessage(body, summarize, instructions?.trim() || undefined));
				this.reset("contextual");
			})
			.finally(() => {
				this.asked--;
				this.sync();
			});
		this.turns = turn.catch(() => {});
		return turn;
	}

	/** A summary of `thread`, written by a session without tools or thinking, on the side chat's model. */
	private async summarize(thread: string): Promise<string> {
		const main = this.host.session;
		const { model } = this.settings();
		if (!model) throw new Error("No model is chosen.");
		const session = await createChild({
			main,
			cwd: this.host.runtime.cwd,
			systemPrompt: this.systemPrompt ?? main.systemPrompt,
			instructions: SUMMARY_PROMPT,
			model,
			thinkingLevel: "off",
			tools: [],
			messages: [],
		});
		this.summary = session;
		this.sync();
		try {
			await session.prompt(thread, { source: "extension" });
			const response = session.state.messages.findLast((message) => message.role === "assistant");
			if (!response || response.stopReason === "aborted") throw new Error("The summary was stopped.");
			if (response.stopReason === "error") throw new Error(response.errorMessage || "The summary failed.");
			return answerOf(response as AssistantMessage).answer;
		} finally {
			this.summary = undefined;
			session.dispose();
			this.sync();
		}
	}

	/** What `pi.sendUserMessage` does, answered as soon as pi took the message: now, or as a follow-up of its run. */
	private send(content: string): Promise<void> {
		return new Promise((resolve, reject) => {
			let taken = false;
			this.host.session
				.prompt(content, {
					expandPromptTemplates: false,
					streamingBehavior: "followUp",
					source: "extension",
					preflightResult: () => {
						taken = true;
						resolve();
					},
				})
				// Once taken, how the run goes is the main conversation's to tell.
				.catch((error) => (taken ? undefined : reject(error)));
		});
	}
}
