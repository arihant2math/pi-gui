// The subagents of a host's session: the list the page shows (`state.subagents`), and a conversation for each one.
//
// A subagent the session started is the conversation `agent:<id>`. While it runs, its host's events are passed on under
// that name, one for one, and its snapshot is the child's; afterwards the snapshot is read from its session file. A
// subagent's host does the same for the agents it starts, so what it pushes about `agent:<b>` is passed on here as
// `agent:<a>/<b>`: a path of ids names an agent at any depth. An entry's images are named after that path too.

import type { SubagentStart } from "../../../protocol/host.ts";
import type {
	ConversationId,
	SessionEvent,
	SessionSnapshot,
	Subagent,
	WireAgentEvent,
} from "../../../protocol/session.ts";
import type { Conversation, HostContext } from "../../feature.ts";
import { readBlob, readSnapshot, toAgentEntry } from "../../snapshot.ts";
import { type Ending, type HostRun, runHost } from "./child.ts";
import { listSubagents, sessionFile, subagentIds, subagentsDir } from "./files.ts";

/** A subagent this host has a conversation for: one of its session's, or one further down. */
interface Known {
	conversation: Conversation;
	/** The run that tells of it now, and its conversation's name there. */
	live: { run: HostRun; conversation: ConversationId } | undefined;
	/** What its events' numbers in `live` and here differ by, once one came. */
	offset: number | undefined;
}

/** The id of the agent a path ends in, and of whoever started it: the agent before it, else the session. */
function ends(path: string, session: string): { id: string; parent: string } {
	const ids = path.split("/");
	return { id: ids[ids.length - 1], parent: ids[ids.length - 2] ?? session };
}

/** The subagents of one host. */
export class Agents {
	private readonly host: HostContext;
	private readonly known = new Map<string, Known>();
	private readonly runs = new Map<string, HostRun>();
	private list = new Map<string, Subagent>();
	private session = "";

	constructor(host: HostContext) {
		this.host = host;
	}

	/** How many of the session's subagents run now. */
	get running(): number {
		return this.runs.size;
	}

	/** Whether the session's subagent `id` runs now. */
	isRunning(id: string): boolean {
		return this.runs.has(id);
	}

	/** The folder that holds the files of the session's subagents. */
	get dir(): string {
		return subagentsDir(this.session);
	}

	/** Take up the session `session`: its subagents are those its folder holds. Those of another session are let go. */
	restore(session: string): void {
		if (session === this.session) return;
		this.stopAll();
		this.runs.clear();
		for (const { conversation } of this.known.values()) conversation.close();
		this.known.clear();
		this.session = session;
		this.list = new Map(listSubagents(this.dir).map((agent) => [agent.id, agent]));
		for (const id of this.list.keys()) this.open(id);
		this.publish();
	}

	/** Run the session's subagent `agent` in a host of its own until that has ended. `onEvent` hears of its own events. */
	async run(
		agent: Subagent,
		start: SubagentStart,
		signal: AbortSignal | undefined,
		onEvent: (event: WireAgentEvent) => void,
	): Promise<Ending> {
		const { id } = agent;
		this.list.set(id, agent);
		this.publish();
		this.open(id);
		const run = runHost(start, (event) => {
			// A session that was replaced meanwhile no longer hears of its agents.
			if (this.runs.get(id) !== run) return;
			if (event.conversation === "main" && event.type === "agent") onEvent(event.event);
			this.forward(id, run, event);
		});
		this.runs.set(id, run);
		const stop = () => run.stop();
		signal?.addEventListener("abort", stop, { once: true });
		if (signal?.aborted) stop();
		const ending = await run.ended;
		signal?.removeEventListener("abort", stop);
		if (this.runs.get(id) !== run) return ending;
		this.runs.delete(id);
		for (const [path, known] of this.known) {
			if (known.live?.run !== run) continue;
			known.live = undefined;
			known.offset = undefined;
			// A run that was cut short said nothing of its end, so the page is told how its conversations stand.
			if (!ending.finished) void this.settle(path, known);
		}
		return ending;
	}

	/** Record how the run of the session's subagent `id` ended. */
	finish(id: string, error: string | undefined): void {
		const agent = this.list.get(id);
		if (!agent) return;
		this.list.set(id, { ...agent, status: error === undefined ? "completed" : "failed", endedAt: Date.now(), error });
		this.publish();
	}

	/** Stop every subagent of the session that runs now. */
	stopAll(): void {
		for (const run of this.runs.values()) run.stop();
	}

	/** Stop the subagent at `path`, wherever below this session it runs. */
	async stop(path: string): Promise<void> {
		const [id, ...below] = path.split("/");
		const run = this.runs.get(id);
		if (!run) throw new Error("That subagent isn't running.");
		if (below.length === 0) run.stop();
		else await run.request("session.abort", { conversation: `agent:${below.join("/")}` });
	}

	private publish(): void {
		this.host.patchState({ subagents: [...this.list.values()] });
	}

	/** Have a conversation for the agent at `path`, and for the agents its files say it started. */
	private open(path: string): Known {
		let known = this.known.get(path);
		if (known) return known;
		const conversation = this.host.open(`agent:${path}`, {
			snapshot: () => this.snapshot(path),
			abort: () => this.stop(path),
			blob: (blob) => this.blob(path, blob),
		});
		known = { conversation, live: undefined, offset: undefined };
		this.known.set(path, known);
		for (const below of subagentIds(subagentsDir(ends(path, this.session).id))) this.open(`${path}/${below}`);
		return known;
	}

	/** Pass on what the host of the session's subagent `id` pushed, under the name the conversation has here. */
	private forward(id: string, run: HostRun, event: SessionEvent): void {
		const { conversation, seq, ...body } = event;
		if (conversation === "side") return;
		const path = conversation === "main" ? id : `${id}/${conversation.slice("agent:".length)}`;
		const known = this.open(path);
		known.live = { run, conversation };
		known.offset = known.conversation.seq + 1 - seq;
		if (body.type === "snapshot") body.snapshot = this.renamed(body.snapshot, path, body.snapshot.seq + known.offset);
		if (body.type === "agent" && body.event.type === "entry_appended") {
			body.event.entry = toAgentEntry(body.event.entry, path);
		}
		known.conversation.emit(body);
	}

	private renamed(snapshot: SessionSnapshot, path: string, seq: number): SessionSnapshot {
		const entries = snapshot.entries.map((entry) => toAgentEntry(entry, path));
		return { ...snapshot, conversation: `agent:${path}`, entries, seq };
	}

	/** An image of the agent at `path`. Its file has it: pi writes an entry there before it tells of it. */
	private async blob(path: string, blob: string): Promise<{ mimeType: string; data: string }> {
		const { id, parent } = ends(path, this.session);
		const file = sessionFile(subagentsDir(parent), id);
		if (!file) throw new Error("That image isn't in this session.");
		return readBlob(file, blob);
	}

	/** The conversation of the agent at `path` as it is now: its host's while that runs, else its file's. */
	private async snapshot(path: string): Promise<SessionSnapshot> {
		const known = this.known.get(path);
		if (!known) throw new Error("That conversation isn't open.");
		const { live } = known;
		if (live) {
			try {
				const snapshot = await live.run.request("session.snapshot", { conversation: live.conversation });
				// The child's events up to the snapshot have all come by now, so none of them is counted twice.
				const seq = known.offset === undefined ? known.conversation.seq : snapshot.seq + known.offset;
				return this.renamed(snapshot, path, seq);
			} catch {
				// It ended meanwhile, and then its file holds all of it.
			}
		}
		return this.read(path, known);
	}

	private async read(path: string, known: Known): Promise<SessionSnapshot> {
		const { id, parent } = ends(path, this.session);
		const file = sessionFile(subagentsDir(parent), id);
		if (!file) throw new Error("That subagent ended before it wrote anything.");
		const snapshot = await readSnapshot(file);
		const state = { ...snapshot.state, subagents: listSubagents(subagentsDir(id)) };
		return this.renamed({ ...snapshot, state }, path, known.conversation.seq);
	}

	private async settle(path: string, known: Known): Promise<void> {
		try {
			known.conversation.emit({ type: "snapshot", snapshot: await this.read(path, known) });
		} catch {
			// It left no file; there is nothing to show of it.
		}
	}
}
