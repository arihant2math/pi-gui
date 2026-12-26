// Starts the real host for a test, the way the server does, with nothing of the person's: a temporary home, agent
// dir, folder and folder for temporary files, pi offline, and a scripted model in place of a provider.

import { type ChildProcess, fork } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Context, FauxContentBlock, ToolCall } from "@earendil-works/pi-ai";
import type { FromHost, HostAsks, HostStart, ToHost } from "../../src/protocol/host.ts";
import type { Events, SessionMethods, SessionSummary } from "../../src/protocol/methods.ts";
import type { SessionEntry, SessionEvent, SessionSnapshot, WireAgentEvent } from "../../src/protocol/session.ts";

const MAIN = fileURLToPath(new URL("../../src/host/main.ts", import.meta.url));

/** One scripted answer of the model. */
export interface Reply {
	content: FauxContentBlock[];
	stopReason?: "stop" | "toolUse" | "error";
	errorMessage?: string;
}

/** A reply that is only text. */
export function says(text: string): Reply {
	return { content: [{ type: "text", text }] };
}

/** A reply that calls one tool. */
export function calls(name: string, args: ToolCall["arguments"]): Reply {
	return { content: [{ type: "toolCall", id: `call-${name}`, name, arguments: args }], stopReason: "toolUse" };
}

/** The settings that name the package `installExtension` puts in place. */
export const PACKAGES = { packages: ["npm:pi-ghostty"] };

/** Put an extension in the place of an allowed package, installed as pi's settings name it: the lock loads it. */
export function installExtension(agentDir: string, source: string): void {
	const dir = join(agentDir, "npm", "node_modules", "pi-ghostty");
	mkdirSync(dir, { recursive: true });
	const manifest = { name: "pi-ghostty", version: "1.0.0", pi: { extensions: ["./index.js"] } };
	writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
	writeFileSync(join(dir, "index.js"), source);
	writeFileSync(join(agentDir, "settings.json"), JSON.stringify(PACKAGES));
}

type Params<M extends keyof SessionMethods> = Omit<SessionMethods[M]["params"], "session">;
type Changed = Events["global.changed"]["what"];

/** A running host and what it has sent. */
export interface TestHost {
	/** The folder the session works in. */
	cwd: string;
	agentDir: string;
	ready: Extract<FromHost, { type: "ready" }>;
	/** Every event of the main conversation so far, in order. */
	events: SessionEvent[];
	/** Every event of the other conversations so far, in order. */
	others: SessionEvent[];
	/** What the scripted model was sent, one context per request, in order. */
	requests(): Context[];
	replaced: string[];
	summaries: (Partial<SessionSummary> & { id: string })[];
	/** What the host said it changed of pi's settings, sign-ins and models. */
	changes: Changed[];
	/** Tell the host that something outside it changed. */
	changed(what: Changed): void;
	request<M extends keyof SessionMethods>(method: M, params: Params<M>): Promise<SessionMethods[M]["result"]>;
	/** The first event not yet waited for that `match` accepts; events before it are passed over. */
	until(match: (event: SessionEvent) => boolean): Promise<SessionEvent>;
	/** Wait for the agent event of this type. */
	agent<T extends WireAgentEvent["type"]>(type: T): Promise<Extract<WireAgentEvent, { type: T }>>;
	stop(): Promise<void>;
}

/** What a test fixes before its host starts. */
export interface Setup {
	replies?: Reply[];
	/** What subagents answer, by the message each was last given. */
	subagents?: Record<string, Reply[]>;
	/** More of the host's environment. */
	env?: Record<string, string>;
	tokensPerSecond?: number;
	/** Defaults to a new session in the temporary folder. */
	start?: (cwd: string) => HostStart;
	/** What the server answers what the host asks it; what it throws is the server's refusal. */
	server?: (method: keyof HostAsks, params: unknown) => unknown;
	/** Put files into the agent dir and the folder first. */
	prepare?: (dirs: { agentDir: string; cwd: string }) => void;
}

/** Start a host and wait until it is ready. */
export async function startHost(setup: Setup = {}): Promise<TestHost> {
	// Under /tmp, not the system's long temporary folder: the kernel's socket lies below it, and a socket's path is short.
	const root = mkdtempSync("/tmp/pi-gui-host-");
	const agentDir = join(root, "agent");
	const cwd = join(root, "project");
	const temporary = join(root, "tmp");
	for (const dir of [agentDir, cwd, temporary]) mkdirSync(dir);
	setup.prepare?.({ agentDir, cwd });
	const script = join(root, "script.json");
	const record = join(root, "requests.jsonl");
	writeFileSync(
		script,
		JSON.stringify({
			tokensPerSecond: setup.tokensPerSecond,
			record,
			replies: setup.replies ?? [],
			subagents: setup.subagents,
		}),
	);

	const child: ChildProcess = fork(MAIN, {
		cwd,
		serialization: "advanced",
		env: {
			PATH: process.env.PATH,
			HOME: root,
			TMPDIR: temporary,
			// One for all tests: otherwise each host compiles all code anew and writes it to its own temporary folder.
			NODE_COMPILE_CACHE: join(tmpdir(), "node-compile-cache"),
			PI_CODING_AGENT_DIR: agentDir,
			PI_OFFLINE: "1",
			PI_GUI_FAUX: script,
			...setup.env,
		},
	});

	const events: SessionEvent[] = [];
	const others: SessionEvent[] = [];
	const replaced: string[] = [];
	const summaries: TestHost["summaries"] = [];
	const changes: Changed[] = [];
	const answers = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
	let waiting: (() => void) | undefined;
	let cursor = 0;
	let nextId = 0;
	let ready: (message: TestHost["ready"]) => void = () => {};
	const whenReady = new Promise<TestHost["ready"]>((resolve, reject) => {
		ready = resolve;
		child.once("exit", (code) => reject(new Error(`The host exited with ${code} before it was ready.`)));
	});

	child.on("message", (message: FromHost) => {
		switch (message.type) {
			case "ready":
				ready(message);
				break;
			case "response": {
				const { response } = message;
				const answer = answers.get(response.id);
				answers.delete(response.id);
				if (response.ok) answer?.resolve(response.result);
				else answer?.reject(new Error(response.error));
				break;
			}
			case "push":
				(message.push.data.conversation === "main" ? events : others).push(message.push.data);
				waiting?.();
				break;
			case "ask": {
				const { id, method, params } = message;
				try {
					post({ type: "answer", answer: { id, ok: true, result: setup.server?.(method, params) as never } });
				} catch (error) {
					post({ type: "answer", answer: { id, ok: false, error: (error as Error).message } });
				}
				break;
			}
			case "replaced":
				replaced.push(message.to);
				break;
			case "summary":
				summaries.push(message.summary);
				break;
			case "changed":
				changes.push(message.what);
				break;
		}
	});

	const post = (message: ToHost) => child.send(message);
	post({ type: "start", start: setup.start?.(cwd) ?? { kind: "new", cwd } });

	const until: TestHost["until"] = async (match) => {
		for (;;) {
			while (cursor < events.length) {
				const event = events[cursor++];
				if (match(event)) return event;
			}
			await new Promise<void>((resolve) => {
				waiting = resolve;
			});
		}
	};

	return {
		cwd,
		agentDir,
		ready: await whenReady,
		events,
		others,
		requests: () =>
			existsSync(record)
				? readFileSync(record, "utf8")
						.split("\n")
						.filter(Boolean)
						.map((line) => JSON.parse(line))
				: [],
		replaced,
		summaries,
		changes,
		changed: (what) => post({ type: "changed", what }),
		request: (method, params) =>
			new Promise((resolve, reject) => {
				const id = nextId++;
				answers.set(id, { resolve: resolve as (value: unknown) => void, reject });
				post({ type: "request", request: { id, method, params: { session: "", ...params } as never } });
			}),
		until,
		agent: async (type) => {
			const event = await until((each) => each.type === "agent" && each.event.type === type);
			return (event as Extract<SessionEvent, { type: "agent" }>).event as never;
		},
		stop: async () => {
			const exited = new Promise((resolve) => child.once("exit", resolve));
			// A host that does not end by itself fails the test instead of hanging it.
			const killer = setTimeout(() => child.kill("SIGKILL"), 5000);
			child.disconnect();
			const code = await exited;
			clearTimeout(killer);
			rmSync(root, { recursive: true, force: true });
			if (code !== 0) throw new Error(`The host ended with ${code}.`);
		},
	};
}

/** The messages of `role` in the session of `host`, in the order they were written: each one's entry and its text. */
export async function messagesOf(
	host: TestHost,
	role: "user" | "assistant",
): Promise<{ entryId: string; text: string }[]> {
	const { entries } = await host.request("session.snapshot", {});
	return entries.flatMap((entry) => {
		if (entry.type !== "message" || entry.message.role !== role) return [];
		const { content } = entry.message;
		const parts =
			typeof content === "string" ? [content] : content.map((part) => (part.type === "text" ? part.text : ""));
		return [{ entryId: entry.id, text: parts.join("") }];
	});
}

/** The entries and leaf a page would hold after starting from `snapshot` and applying `events`. */
export function replay(
	snapshot: SessionSnapshot,
	events: SessionEvent[],
): { entries: SessionEntry[]; leafId: string | null } {
	let entries = [...snapshot.entries];
	let leafId = snapshot.leafId;
	let seq = snapshot.seq;
	for (const event of events) {
		if (event.seq <= seq) continue;
		seq = event.seq;
		if (event.type === "snapshot") {
			entries = [...event.snapshot.entries];
			leafId = event.snapshot.leafId;
		} else if (event.type === "agent" && event.event.type === "entry_appended") {
			entries.push(event.event.entry);
			leafId = event.event.entry.id;
		}
	}
	return { entries, leafId };
}
