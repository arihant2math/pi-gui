// The transcript's rows, from a conversation's state. Pure; this is where the transcript's rules are.
//
// The rows are the current branch, from the root to the leaf, then the message being written, then what is going on
// now. A run of the agent's work between two texts (its tool calls and thinking) is one `run` row; its steps are never
// rows of their own below detail 3. The grouping follows Pi Roam's plugins/transcript/rows.ts, over pi's entries.
// pi's notices stand after the rows they are about, never inside a run (`notices.ts`). Every row and step comes from
// the cache: one built from the same inputs is the same object.

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, ImageContent, TextContent, ToolCall, ToolResultMessage } from "@earendil-works/pi-ai";
import type { Activity, SessionEntry } from "../../../protocol/session.ts";
import { branchOf } from "./branch.ts";
import { answerOf, branchSummaryText, imagesOf, saidOf, skillOf, textOf } from "./content.ts";
import type { KeptValues } from "./kept.ts";
import { cacheMisses, droppedReasoning, NO_NOTICES, type Notice, type NoticeChoice, summaryCost } from "./notices.ts";
import { parsePartialJson } from "./partial-json.ts";
import type { ConversationState, ToolRun } from "./state.ts";

/**
 * How much of a turn shows. 1: only answers, everything else on one line per turn. 2: texts, with thinking and calls
 * on a line between them. 3: thinking as a row of its own, closed. 4: thinking open and each call a row of its own.
 */
export type Detail = 1 | 2 | 3 | 4;

/**
 * Where a tool call stands: its arguments still being written, running (or about to), over, failed, or left without
 * a result because its run was stopped or its host was gone.
 */
export type CallStatus = "writing" | "running" | "done" | "failed" | "stopped";

/** A tool call with what came of it so far. A call made by another call (a codemode script's) has the same shape. */
export interface Call {
	readonly kind: "call";
	readonly id: string;
	readonly name: string;
	/** Its arguments: whole, or as far as they are written. */
	readonly args: Readonly<Record<string, unknown>>;
	readonly status: CallStatus;
	/** What it gave the model: its result's content, or while it runs what it has so far. */
	readonly content: readonly (TextContent | ImageContent)[];
	/** The tool's own details of its result, or of what it has so far. */
	readonly details: unknown;
	readonly durationMs: number | undefined;
	/** The calls it made itself, in order. */
	readonly nested: readonly Call[];
	/** When the answer that made it began, and when its result came. */
	readonly at: number;
	readonly endedAt: number | undefined;
}

/** An answer's thinking. */
export interface Thought {
	readonly kind: "thought";
	readonly id: string;
	readonly text: string;
	/** Still being written. */
	readonly writing: boolean;
	readonly at: number;
	/** When its answer ended, any text after the thinking included; the thinking's own end is told nowhere. */
	readonly endedAt: number | undefined;
}

/** At detail 1, an answer's text that calls follow: a step of its run, not an answer of its own. */
export interface Note {
	readonly kind: "note";
	readonly id: string;
	readonly text: string;
	readonly at: number;
}

/** One step of a run. */
export type Step = Call | Thought | Note;

/** What a marker row marks. */
export type Marker =
	| {
			readonly type: "compacted";
			readonly summary: string;
			readonly tokensBefore: number;
			/** How many messages before it stayed in the context as they were. */
			readonly kept: number;
	  }
	| { readonly type: "branch"; readonly summary: string }
	/** A compaction the person stopped; `auto` when pi had started it. */
	| { readonly type: "uncompacted"; readonly auto: boolean }
	| { readonly type: "model"; readonly provider: string; readonly modelId: string }
	| { readonly type: "thinking"; readonly level: string }
	| { readonly type: "stopped" };

/** What is being summarized: the context (and why), or a branch left behind. */
export type Compacting = NonNullable<Activity["compacting"]> | "branch";

/** One row of the transcript. */
export type Row =
	| { readonly kind: "edge"; readonly key: string }
	| {
			readonly kind: "user";
			readonly key: string;
			readonly entryId: string;
			readonly text: string;
			readonly images: readonly ImageContent[];
			/** The skill the message calls, when it calls one. */
			readonly skill: string | undefined;
			readonly at: number;
	  }
	| {
			readonly kind: "answer";
			readonly key: string;
			readonly text: string;
			readonly at: number;
			/** Still being written. */
			readonly writing: boolean;
			/** Its turn ended with it: no calls follow. */
			readonly final: boolean;
			/** Its turn's calls, for what they left the reader to open; none unless it is `final`. */
			readonly calls: readonly Call[];
	  }
	| {
			readonly kind: "run";
			readonly key: string;
			/** Its first step's id, which names the run in the Steps pane; none before its first step. */
			readonly id: string | undefined;
			readonly steps: readonly Step[];
			/** The agent works on it now. */
			readonly going: boolean;
			readonly from: number | undefined;
			/** When it ended; none while it goes on, nor after a last thought while its answer is still being written. */
			readonly to: number | undefined;
			/** An extension's words for the wait before the first step, in place of "Working…". */
			readonly waitingWords: string | undefined;
			/** An extension's words for a thought behind the line, in place of "Thinking…" and "Thought". */
			readonly thoughtWords: string | undefined;
	  }
	| { readonly kind: "thought"; readonly key: string; readonly thought: Thought; readonly open: boolean }
	| { readonly kind: "step"; readonly key: string; readonly call: Call }
	| { readonly kind: "marker"; readonly key: string; readonly marker: Marker }
	| { readonly kind: "compacting"; readonly key: string; readonly what: Compacting }
	/** One of pi's opt-in notices, or its extra-usage warning. */
	| { readonly kind: "notice"; readonly key: string; readonly notice: Notice }
	| {
			readonly kind: "custom";
			readonly key: string;
			readonly customType: string;
			readonly text: string;
			readonly images: readonly ImageContent[];
			readonly details: unknown;
	  }
	| {
			readonly kind: "bash";
			readonly key: string;
			/** Unknown for a command another page started. */
			readonly command: string | undefined;
			readonly output: string;
			readonly running: boolean;
			readonly exitCode: number | undefined;
			readonly cancelled: boolean;
			/** Where the whole output is, when the shown one is cut. */
			readonly fullOutputPath: string | undefined;
			/** Kept out of the model's context (`!!`). */
			readonly excluded: boolean;
	  }
	| {
			readonly kind: "failed";
			readonly key: string;
			/** What failed: an answer (`error`), an answer cut at the model's limit (`length`), a compaction. */
			readonly reason: "error" | "length" | "compaction";
			readonly message: string | undefined;
	  }
	| {
			readonly kind: "retry";
			readonly key: string;
			readonly retry: NonNullable<Activity["retry"]>;
			/** What failed and is tried again: an answer, or the summary of a compaction or of a branch. */
			readonly of: "answer" | "summary";
	  }
	| {
			readonly kind: "queued";
			readonly key: string;
			/** How it waits: to steer the run, or to follow it. */
			readonly mode: "steer" | "followUp";
			readonly index: number;
			readonly text: string;
	  };

/** A row of one kind. */
export type RowOf<K extends Row["kind"]> = Extract<Row, { readonly kind: K }>;

const NO_CONTENT: readonly (TextContent | ImageContent)[] = [];
const NO_CALLS: readonly Call[] = [];
const NO_STEPS: readonly Step[] = [];

/** The message entry after the one at `index`: between a failed answer and its retry pi notes a context edit. */
function messageAfter(branch: readonly SessionEntry[], index: number): SessionEntry | undefined {
	for (let at = index + 1; at < branch.length; at++) if (branch[at]?.type === "message") return branch[at];
	return undefined;
}

/** A model by its two names. */
interface ModelName {
	readonly provider: string;
	readonly modelId: string;
}

function sameModel(a: ModelName | undefined, b: ModelName | undefined): boolean {
	return a?.provider === b?.provider && a?.modelId === b?.modelId;
}

/** The id of the thought of the answer that began at `at`: the same while it is written and once it is an entry. */
export function thoughtId(at: number): string {
	return `t:${at}`;
}

/**
 * The transcript's rows for `state` at `detail`. `notices` says which of pi's notices show. `kept` gives unchanged
 * rows and steps their objects back; it changes nothing else.
 */
export function conversationRows(
	state: ConversationState,
	detail: Detail,
	kept: KeptValues,
	notices: NoticeChoice = NO_NOTICES,
): readonly Row[] {
	const pass = new Pass(state, detail, kept, notices);
	const rows = pass.rows();
	kept.sweep();
	return rows;
}

/** One pass over a state. */
class Pass {
	readonly #state: ConversationState;
	readonly #detail: Detail;
	readonly #kept: KeptValues;
	readonly #notices: NoticeChoice;
	readonly #rows: Row[] = [];
	readonly #keys = new Set<string>();
	readonly #results = new Map<string, ToolResultMessage>();
	readonly #nested = new Map<string, ToolRun[]>();
	/** The answer whose calls may still be about to run: the latest message, if it came in the run going on. */
	#latest: AgentMessage | undefined;
	#steps: Step[] = [];
	/** The calls made since the person's last message. */
	#turn: Call[] = [];
	/** Notices that wait for the run they came in to end: a run's line is never split for one. */
	#due: { key: string; notice: Notice }[] = [];
	/** The answers that paid for a cache miss, where those show. */
	#misses: ReturnType<typeof cacheMisses> | undefined;
	/** What the answer before left out of its request, as its provider counted: a higher count is a new loss. */
	#dropped: Extract<Notice, { type: "reasoningDropped" }> | undefined;
	/** The branch's answers in order, the one being written last, and how many of them stand above. */
	readonly #answers: AssistantMessage[] = [];
	#answered = 0;
	#model: ModelName | undefined;
	#level: string | undefined;
	#modelChange: Extract<SessionEntry, { type: "model_change" }> | undefined;
	#levelChange: Extract<SessionEntry, { type: "thinking_level_change" }> | undefined;
	/** Whether a message of the person's or the agent's stands above: a change before any is the session's start. */
	#spoken = false;
	/** The messages of the person and the agent so far, and how many stood above each entry: what a compaction kept. */
	#said = 0;
	readonly #saidAt = new Map<string, number>();

	constructor(state: ConversationState, detail: Detail, kept: KeptValues, notices: NoticeChoice) {
		this.#state = state;
		this.#detail = detail;
		this.#kept = kept;
		this.#notices = notices;
	}

	rows(): readonly Row[] {
		const state = this.#state;
		const { activity, queue, ui } = state.session;
		const branch = branchOf(state.entries, state.leafId);
		for (const entry of branch) {
			if (entry.type === "message") {
				if (entry.message.role === "toolResult") this.#results.set(entry.message.toolCallId, entry.message);
				else this.#latest = entry.message;
				if (entry.message.role === "assistant") this.#answers.push(entry.message);
			} else if (entry.type === "custom_message") this.#latest = undefined;
			// The message that starts a run comes a moment after its start.
			if (entry.id === state.runFrom) this.#latest = undefined;
		}
		if (state.streaming !== undefined) {
			this.#answers.push(state.streaming);
			this.#latest = state.streaming;
		}
		for (const run of state.runs.values()) {
			if (run.parent === undefined) continue;
			const siblings = this.#nested.get(run.parent);
			if (siblings === undefined) this.#nested.set(run.parent, [run]);
			else siblings.push(run);
		}
		if (this.#notices.cacheMisses) {
			const { cacheReadPrice } = this.#notices;
			this.#misses = this.#kept.keep("misses", [state.entries, cacheReadPrice], () =>
				cacheMisses(state.entries, cacheReadPrice),
			);
		}
		this.#push("edge", [], (key) => ({ kind: "edge", key }));
		this.#uncompacted(null);
		for (const [index, entry] of branch.entries()) {
			this.#entry(entry, messageAfter(branch, index));
			this.#uncompacted(entry.id);
		}
		if (state.streaming !== undefined) this.#assistant(state.streaming, undefined, false);
		// A change made while calls run counts from the next answer: their run goes on, and the change stands after it.
		const calling =
			activity.running && this.#steps.some((step) => step.kind === "call" && step.endedAt === undefined);
		if (calling) this.#flush(true);
		// So does one made while an answer is written, once that answer is an entry.
		if (state.streaming === undefined) this.#changes();
		this.#flush(activity.running);
		this.#extraUsage();

		// A notice says nothing about where the run stands, nor does a compaction's failure.
		const last = this.#rows.findLast(
			(row) => row.kind !== "notice" && !(row.kind === "failed" && row.reason === "compaction"),
		)!;
		// After these the run is over or speaks for itself: the activity flag lags them by an event.
		const settled =
			calling ||
			(last.kind === "run" && last.going) ||
			(last.kind === "answer" && (last.writing || last.final)) ||
			last.kind === "failed" ||
			(last.kind === "marker" && last.marker.type === "stopped");
		const waits = activity.running && ui.workingVisible && !settled;
		// Keyed as the run's row will be, so the line that waits is the element its steps roll on.
		if (waits) {
			this.#push(`run:${last.key}`, [ui.workingMessage], (key) => ({
				kind: "run",
				key,
				id: undefined,
				steps: NO_STEPS,
				going: true,
				from: undefined,
				to: undefined,
				waitingWords: ui.workingMessage,
				thoughtWords: undefined,
			}));
		}
		const compacting: Compacting | undefined =
			activity.compacting ?? (activity.summarizingBranch ? "branch" : undefined);
		if (compacting !== undefined) {
			this.#push(`cmp:${this.#rows.at(-1)!.key}`, [compacting], (key) => ({
				kind: "compacting",
				key,
				what: compacting,
			}));
		}
		const cancelled = state.cancelled;
		if (cancelled !== undefined && compacting === undefined) {
			// Keyed as the live marker was: the marker says its end where it said its start.
			this.#push(`cmp:${this.#rows.at(-1)!.key}`, ["cancelled", cancelled], (key) => ({
				kind: "marker",
				key,
				marker: { type: "uncompacted", auto: cancelled !== "manual" },
			}));
		}
		const retry = activity.retry;
		if (retry !== undefined) {
			const of = compacting === undefined ? "answer" : "summary";
			this.#push("retry", [retry, of], (key) => ({ kind: "retry", key, retry, of }));
		}
		for (const [index, { command, output }] of state.bash.entries()) {
			const running = activity.bash !== undefined && index === state.bash.length - 1;
			// Keyed by the command, not its place, which changes as those before it become entries.
			this.#push(`b:live:${command}`, [command, output, running], (key) => ({
				kind: "bash",
				key,
				command,
				output,
				running,
				exitCode: undefined,
				cancelled: false,
				fullOutputPath: undefined,
				excluded: false,
			}));
		}
		for (const [index, text] of queue.steering.entries()) {
			this.#push(`q:steer:${index}`, [text], (key) => ({ kind: "queued", key, mode: "steer", index, text }));
		}
		for (const [index, text] of queue.followUp.entries()) {
			this.#push(`q:followUp:${index}`, [text], (key) => ({ kind: "queued", key, mode: "followUp", index, text }));
		}
		return this.#rows;
	}

	/** The last compaction's failure, if it came right after `entry`: it stays there as the conversation goes on. */
	#uncompacted(entry: string | null): void {
		const failure = this.#state.failure;
		if (failure === undefined || failure.after !== entry) return;
		this.#flush(false);
		this.#push("fail:compaction", [failure], (key) => ({
			kind: "failed",
			key,
			reason: "compaction",
			message: failure.message,
		}));
	}

	/** Adds the row of `key` built from `inputs`; a key taken already gets a suffix, so no two rows share one. */
	#push<R extends Row>(wanted: string, inputs: readonly unknown[], build: (key: string) => R): void {
		let key = wanted;
		for (let n = 2; this.#keys.has(key); n++) key = `${wanted}~${n}`;
		this.#keys.add(key);
		this.#rows.push(this.#kept.keep(`row:${key}`, inputs, () => build(key)));
	}

	/** One entry's rows; `next` is the message entry after it. */
	#entry(entry: SessionEntry, next: SessionEntry | undefined): void {
		this.#saidAt.set(entry.id, this.#said);
		switch (entry.type) {
			case "message":
				if (entry.message.role === "user" || entry.message.role === "assistant") this.#said++;
				this.#message(entry.message, entry, next);
				break;
			case "custom_message":
				if (entry.display) this.#custom(`c:${entry.id}`, entry, entry.customType, entry.content, entry.details);
				break;
			case "compaction": {
				this.#flush(false);
				const kept = this.#said - (this.#saidAt.get(entry.firstKeptEntryId) ?? this.#said);
				this.#push(`cmp:${this.#rows.at(-1)!.key}`, [entry, kept], (key) => ({
					kind: "marker",
					key,
					marker: { type: "compacted", summary: entry.summary, tokensBefore: entry.tokensBefore, kept },
				}));
				if (this.#notices.compactionCosts) this.#notice(`n:cost:${entry.id}`, summaryCost(entry));
				break;
			}
			case "branch_summary":
				this.#flush(false);
				this.#push(`m:${entry.id}`, [entry], (key) => ({
					kind: "marker",
					key,
					marker: { type: "branch", summary: branchSummaryText(entry.summary) },
				}));
				if (this.#notices.compactionCosts) this.#notice(`n:cost:${entry.id}`, summaryCost(entry));
				break;
			case "usage":
				if (this.#notices.cacheWarming && entry.kind === "cache_warm") {
					this.#notice(`n:warm:${entry.id}`, {
						type: "cacheWarmed",
						cost: entry.usage.cost.total,
						note: entry.note,
					});
				}
				break;
			case "model_change":
				if (this.#spoken) this.#modelChange = entry;
				else this.#model = entry;
				break;
			case "thinking_level_change":
				if (this.#spoken) this.#levelChange = entry;
				else this.#level = entry.thinkingLevel;
				break;
			default:
				// State kept for extensions and for pi itself (usage, labels, names, context edits): nothing to read.
				break;
		}
	}

	#message(message: AgentMessage, entry: SessionEntry, next: SessionEntry | undefined): void {
		switch (message.role) {
			case "user": {
				this.#changes();
				this.#flush(false);
				this.#spoken = true;
				this.#turn = [];
				const said = saidOf(message.content);
				const skill = skillOf(said);
				this.#push(`u:${message.timestamp}`, [message], (key) => ({
					kind: "user",
					key,
					entryId: entry.id,
					text: skill?.text ?? said,
					images: imagesOf(message.content),
					skill: skill?.name,
					at: message.timestamp,
				}));
				break;
			}
			case "assistant": {
				const retried =
					(next?.type === "message" && next.message.role === "assistant") ||
					(next === undefined && this.#state.session.activity.retry !== undefined);
				this.#assistant(message, Date.parse(entry.timestamp), retried);
				this.#notice(`n:miss:${message.timestamp}`, this.#misses?.get(message));
				if (this.#notices.reasoningDrops) {
					const dropped = droppedReasoning(message);
					const before = this.#dropped;
					this.#dropped = dropped;
					// A provider lists a withheld block again with every request that replays it.
					const again = before?.provider === dropped?.provider && (dropped?.count ?? 0) <= (before?.count ?? 0);
					if (!again) this.#notice(`n:drop:${message.timestamp}`, dropped);
				}
				break;
			}
			case "bashExecution":
				this.#flush(false);
				this.#push(`b:${message.timestamp}`, [message], (key) => ({
					kind: "bash",
					key,
					command: message.command,
					output: message.output,
					running: false,
					exitCode: message.exitCode,
					cancelled: message.cancelled,
					fullOutputPath: message.fullOutputPath,
					excluded: message.excludeFromContext === true,
				}));
				break;
			case "custom":
				if (message.display) {
					this.#custom(`c:${entry.id}`, message, message.customType, message.content, message.details);
				}
				break;
			default:
				// Tool results belong to their calls; system messages and summaries in message form are not shown.
				break;
		}
	}

	#custom(
		key: string,
		source: object,
		customType: string,
		content: string | (TextContent | ImageContent)[],
		details: unknown,
	): void {
		this.#flush(false);
		this.#push(key, [source], (key) => ({
			kind: "custom",
			key,
			customType,
			text: textOf(content),
			images: imagesOf(content),
			details,
		}));
	}

	/**
	 * An answer's rows: its thinking into its run, its text as an answer (ending the run; at detail 1 a note of the run
	 * when calls follow), its calls into the run after it, then a stop or a failure. `endedAt`: none while it is
	 * written. `retried`: another attempt follows a failed one, which then says nothing.
	 */
	#assistant(message: AssistantMessage, endedAt: number | undefined, retried: boolean): void {
		const writing = endedAt === undefined;
		this.#changes();
		this.#answered++;
		this.#spoken = true;
		const at = message.timestamp;
		const { text, thinking } = answerOf(message);
		const calls = message.content.filter((part) => part.type === "toolCall");
		const lastPart = message.content.at(-1)?.type;
		if (thinking !== "") {
			const thought = this.#kept.keep<Thought>(
				`thought:${at}`,
				[thinking, writing && lastPart === "thinking", endedAt],
				() => ({
					kind: "thought",
					id: thoughtId(at),
					text: thinking,
					writing: writing && lastPart === "thinking",
					at,
					endedAt,
				}),
			);
			if (this.#detail <= 2) this.#steps.push(thought);
			else {
				this.#flush(false);
				const open = this.#detail === 4;
				this.#push(`th:${at}`, [thought, open], (key) => ({ kind: "thought", key, thought, open }));
			}
		}
		if (text.trim() !== "") {
			if (this.#detail === 1 && calls.length > 0) {
				this.#steps.push(
					this.#kept.keep<Note>(`note:${at}`, [text], () => ({ kind: "note", id: `w:${at}`, text, at })),
				);
			} else {
				this.#flush(false);
				const final = !writing && calls.length === 0;
				const made = [...this.#turn];
				const turn = final ? this.#kept.keep(`turn:${at}`, made, () => made) : NO_CALLS;
				this.#push(`a:${at}`, [text, writing, final, turn], (key) => ({
					kind: "answer",
					key,
					text,
					at,
					writing,
					final,
					calls: turn,
				}));
			}
		}
		for (const [index, part] of message.content.entries()) {
			if (part.type !== "toolCall") continue;
			const argsText = writing ? this.#state.streamingArgs[index] : undefined;
			const call = this.#call(part, at, argsText, message === this.#latest);
			this.#turn.push(call);
			if (this.#detail === 4) this.#push(`s:${call.id}`, [call], (key) => ({ kind: "step", key, call }));
			else this.#steps.push(call);
		}
		if (writing) return;
		if (message.stopReason === "aborted") {
			this.#flush(false);
			this.#push(`stop:${at}`, [], (key) => ({ kind: "marker", key, marker: { type: "stopped" } }));
		} else if ((message.stopReason === "error" || message.stopReason === "length") && !retried) {
			this.#flush(false);
			const reason = message.stopReason;
			const words = message.errorMessage;
			this.#push(`fail:${at}`, [reason, words], (key) => ({ kind: "failed", key, reason, message: words }));
		}
		// A turn ends with its answer (no calls), a stop or a failure.
		if (calls.length === 0 || message.stopReason === "aborted" || message.stopReason === "error") this.#flush(false);
	}

	/**
	 * The call of `part`, with its result, else what its execution has so far; `argsText` while it is written. `latest`:
	 * its answer is `#latest`. A call before that without a result was cut off with its run (a crash).
	 */
	#call(part: ToolCall, at: number, argsText: string | undefined, latest: boolean): Call {
		const id = part.id;
		const result = this.#results.get(id);
		const run = this.#state.runs.get(id);
		const nested = this.#nested.get(id);
		const running = latest && this.#state.session.activity.running;
		return this.#kept.keep(`call:${id}`, [part, argsText, result, run, running, ...(nested ?? [])], () => ({
			kind: "call",
			id,
			name: part.name,
			args: argsText === undefined ? part.arguments : parsePartialJson(argsText),
			status:
				result !== undefined
					? result.isError
						? "failed"
						: "done"
					: run !== undefined
						? run.status
						: argsText !== undefined
							? "writing"
							: running
								? "running"
								: "stopped",
			content: result?.content ?? run?.result?.content ?? NO_CONTENT,
			details: result?.details ?? run?.result?.details,
			durationMs: result?.durationMs ?? run?.durationMs,
			nested:
				nested !== undefined
					? nested.map((each) => this.#nestedRun(each, at))
					: (result?.nestedCalls?.calls.map((record) => recordedCall(record, at)) ?? NO_CALLS),
			at,
			endedAt: result?.timestamp ?? run?.stoppedAt,
		}));
	}

	/** A script's call as its execution's events tell it. */
	#nestedRun(run: ToolRun, at: number): Call {
		const nested = this.#nested.get(run.id);
		return this.#kept.keep(`call:${run.id}`, [run, ...(nested ?? [])], () => ({
			kind: "call",
			id: run.id,
			name: run.name,
			args: isRecord(run.args) ? run.args : {},
			status: run.status,
			content: run.result?.content ?? NO_CONTENT,
			details: run.result?.details,
			durationMs: run.durationMs,
			nested: nested?.map((each) => this.#nestedRun(each, at)) ?? NO_CALLS,
			at,
			endedAt: undefined,
		}));
	}

	/** Shows the model that goes on from here and a thinking level the person changed to, if they differ from before. */
	#changes(): void {
		const model = this.#modelFrom(this.#modelChange ?? this.#model);
		const level = this.#levelChange;
		this.#modelChange = undefined;
		this.#levelChange = undefined;
		if (model !== undefined && !sameModel(model, this.#model)) {
			this.#model = model;
			if (this.#spoken) {
				this.#flush(false);
				const { provider, modelId } = model;
				// Keyed by its place: it may show before pi has an entry for the change, or without one.
				this.#push(`model:${this.#rows.at(-1)!.key}`, [provider, modelId], (key) => ({
					kind: "marker",
					key,
					marker: { type: "model", provider, modelId },
				}));
			}
		}
		if (level !== undefined && level.thinkingLevel !== this.#level) {
			this.#level = level.thinkingLevel;
			this.#flush(false);
			this.#push(`m:${level.id}`, [level], (key) => ({
				kind: "marker",
				key,
				marker: { type: "thinking", level: level.thinkingLevel },
			}));
		}
	}

	/**
	 * The model that goes on from here; `recorded` is what the entries say. pi writes an entry only when a model is set:
	 * after a move in the tree the branch may end in a change that is no longer in force, or lack the one that is, and a
	 * change made while an answer is written stands before that answer. So the next answer tells, and after the last one
	 * the session.
	 */
	#modelFrom(recorded: ModelName | undefined): ModelName | undefined {
		const answer = this.#answers[this.#answered];
		if (answer !== undefined) return { provider: answer.provider, modelId: answer.model };
		const { model } = this.#state.session;
		return model === undefined ? recorded : { provider: model.provider, modelId: model.id };
	}

	/** Says `notice` here, or once the run being collected has ended. */
	#notice(key: string, notice: Notice | undefined): void {
		if (notice === undefined) return;
		this.#due.push({ key, notice });
		if (this.#steps.length === 0) this.#sayDue();
	}

	/** The notices that waited, as rows. Cache warmings in a row with the same note are one line with their sum. */
	#sayDue(): void {
		for (const { key, notice } of this.#due) {
			const last = this.#rows.at(-1);
			if (
				notice.type === "cacheWarmed" &&
				last?.kind === "notice" &&
				last.notice.type === "cacheWarmed" &&
				last.notice.note === notice.note
			) {
				const cost = last.notice.cost + notice.cost;
				this.#rows.pop();
				this.#keys.delete(last.key);
				this.#push(last.key, [cost, notice.note], (key) => ({
					kind: "notice",
					key,
					notice: { type: "cacheWarmed", cost, note: notice.note },
				}));
			} else this.#push(key, [JSON.stringify(notice)], (key) => ({ kind: "notice", key, notice }));
		}
		this.#due = [];
	}

	/** pi's extra-usage warning, after the row it was due at and that row's own notices. */
	#extraUsage(): void {
		const after = this.#notices.extraUsageAfter;
		let at = after === undefined ? -1 : this.#rows.findIndex((row) => row.key === after);
		if (at === -1) return;
		while (this.#rows[at + 1]?.kind === "notice") at++;
		const row = this.#kept.keep<Row>("row:n:extra", [], () => ({
			kind: "notice",
			key: "n:extra",
			notice: { type: "extraUsage" },
		}));
		this.#rows.splice(at + 1, 0, row);
	}

	/** Ends the run being collected: its row, keyed after the row before it. `going`: the agent works on it now. */
	#flush(going: boolean): void {
		const steps = this.#steps;
		if (steps.length === 0) {
			this.#sayDue();
			return;
		}
		this.#steps = [];
		let to: number | undefined = 0;
		for (const step of steps) to = Math.max(to, step.at, step.kind === "call" ? (step.endedAt ?? 0) : 0);
		const last = steps.at(-1)!;
		if (last.kind === "thought") to = last.endedAt;
		const thoughtWords = this.#state.session.ui.hiddenThinkingLabel;
		this.#push(`run:${this.#rows.at(-1)!.key}`, [going, thoughtWords, ...steps], (key) => ({
			kind: "run",
			key,
			id: steps[0]!.id,
			steps,
			going,
			from: steps[0]!.at,
			to: going ? undefined : to,
			waitingWords: undefined,
			thoughtWords,
		}));
		this.#sayDue();
	}
}

type NestedRecord = NonNullable<ToolResultMessage["nestedCalls"]>["calls"][number];

/** A script's call as its script's result recorded it: its arguments and how it ended, never its result. */
function recordedCall(record: NestedRecord, at: number): Call {
	return {
		kind: "call",
		id: record.id,
		name: record.name,
		args: record.arguments ?? {},
		status: record.status === "ok" ? "done" : record.status === "error" ? "failed" : "stopped",
		content: record.error === undefined ? NO_CONTENT : [{ type: "text", text: record.error }],
		details: undefined,
		durationMs: record.durationMs,
		nested: NO_CALLS,
		at,
		endedAt: undefined,
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
