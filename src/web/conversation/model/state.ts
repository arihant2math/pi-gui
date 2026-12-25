// A conversation's state in the page: what its snapshot said, moved on by the events after it.
//
// Everything here is plain data, and the entries are pi's own.

import type { AgentToolResult } from "@earendil-works/pi-agent-core";
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type {
	ConversationId,
	RunningCommand,
	SessionEntry,
	SessionSnapshot,
	SessionState,
	UiRequest,
} from "../../../protocol/session.ts";

/** A tool call's execution as its events tell it: what it has so far while it runs, its result once over. */
export interface ToolRun {
	readonly id: string;
	readonly name: string;
	readonly args: unknown;
	/** The call that made this one (a codemode script's), if any. */
	readonly parent: string | undefined;
	/** `stopped`: its host was gone before it ended. */
	readonly status: "running" | "done" | "failed" | "stopped";
	readonly result: AgentToolResult<unknown> | undefined;
	readonly durationMs: number | undefined;
	/** When its host was gone, for a `stopped` one: no result will say when it ended. */
	readonly stoppedAt?: number;
}

/** Text the host put into the composer; `seq` tells one put from the next. */
export interface EditorPut {
	readonly seq: number;
	readonly op: "set" | "paste" | "front";
	readonly text: string;
}

/** A conversation's state in the page. */
export interface ConversationState {
	readonly sessionId: string;
	readonly conversation: ConversationId;
	readonly file: string | undefined;
	readonly cwd: string;
	/** False while only the server's read-only snapshot is here: nothing can be sent yet. */
	readonly live: boolean;
	/** The last event applied; events at or below it are dropped. */
	readonly seq: number;
	/** The whole tree in file order. */
	readonly entries: readonly SessionEntry[];
	readonly leafId: string | null;
	/** The leaf as the last run began; `undefined` when none has begun since the snapshot. */
	readonly runFrom: string | null | undefined;
	readonly session: SessionState;
	/** The assistant message being written, or just ended and not yet an entry. */
	readonly streaming: AssistantMessage | undefined;
	/** The JSON text of each streaming tool call's arguments, by its place in the message's content. */
	readonly streamingArgs: readonly (string | undefined)[];
	/** Tool executions running at the snapshot or seen since, by call id. */
	readonly runs: ReadonlyMap<string, ToolRun>;
	/** The person's `!` commands whose messages are not in the entries yet, oldest first; only the last can still run. */
	readonly bash: readonly RunningCommand[];
	/** Why the last compaction failed, and the entry it came after, until the next one: a run may start right after it. */
	readonly failure: { readonly message: string; readonly after: string | null } | undefined;
	/** The compaction the person stopped last, by what had started it, until the next run or compaction. */
	readonly cancelled: NonNullable<SessionState["activity"]["compacting"]> | undefined;
	/** What the host waits for the person to decide, oldest first. */
	readonly requests: readonly UiRequest[];
	readonly editor: EditorPut | undefined;
}

/** The state a snapshot describes. */
export function createConversation(snapshot: SessionSnapshot): ConversationState {
	return {
		sessionId: snapshot.sessionId,
		conversation: snapshot.conversation,
		file: snapshot.file,
		cwd: snapshot.cwd,
		live: snapshot.live,
		seq: snapshot.seq,
		entries: snapshot.entries,
		leafId: snapshot.leafId,
		runFrom: undefined,
		session: snapshot.state,
		streaming: snapshot.streaming,
		streamingArgs: Object.assign([], snapshot.streamingArgs),
		runs: new Map(
			snapshot.toolCalls.map((call) => [
				call.toolCallId,
				{
					id: call.toolCallId,
					name: call.toolName,
					args: call.args,
					parent: call.parentToolCallId,
					status: "running",
					result: call.partialResult,
					durationMs: undefined,
				},
			]),
		),
		bash: snapshot.bash ?? [],
		failure: undefined,
		cancelled: undefined,
		requests: snapshot.requests,
		editor: undefined,
	};
}
