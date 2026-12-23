// What the server tests share: the real server on a free port over a temporary home and agent directory, with no
// program of the person's to run (a `trash` that would reach their real one), and a client that speaks to it as a
// page does.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import type { Events, Methods } from "../../src/protocol/methods.ts";
import type { Push, ServerMessage } from "../../src/protocol/wire.ts";
import { startServer } from "../../src/server/server.ts";

/** A page's end of the WebSocket. */
export class Client {
	private readonly socket: WebSocket;
	private readonly answers = new Map<number, (message: ServerMessage) => void>();
	private readonly pushes: Push[] = [];
	private readonly waiting = new Set<() => void>();
	private nextId = 1;

	constructor(socket: WebSocket) {
		this.socket = socket;
		socket.on("message", (data) => {
			const message: ServerMessage = JSON.parse(data.toString());
			if ("id" in message) this.answers.get(message.id)?.(message);
			else this.pushes.push(message);
			for (const wake of this.waiting) wake();
			this.waiting.clear();
		});
	}

	/** Call a method; rejects with the server's words when it fails. */
	call<M extends keyof Methods>(method: M, params: Methods[M]["params"]): Promise<Methods[M]["result"]> {
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			this.answers.set(id, (message) => {
				if ("ok" in message && message.ok) resolve(message.result);
				else reject(new Error("error" in message ? message.error : "no answer"));
			});
			this.socket.send(JSON.stringify({ id, method, params }));
		});
	}

	/** The first push of an event that passes `where`, among those received and those to come; it is taken out. */
	async pushed<E extends keyof Events>(event: E, where: (push: Push<E>) => boolean = () => true): Promise<Push<E>> {
		for (;;) {
			const at = this.pushes.findIndex((push) => push.event === event && where(push as Push<E>));
			if (at !== -1) return this.pushes.splice(at, 1)[0] as Push<E>;
			await new Promise<void>((resolve) => this.waiting.add(resolve));
		}
	}

	/** Drop the pushes that came so far, so that a wait sees only what comes after. */
	forget(): void {
		this.pushes.length = 0;
	}

	/** The pushes of an event that came and were not taken. */
	received<E extends keyof Events>(event: E): Push<E>[] {
		return this.pushes.filter((push) => push.event === event) as Push<E>[];
	}

	close(): void {
		this.socket.close();
	}
}

/** A started server for one test file. */
export interface Harness {
	/** `http://127.0.0.1:<port>` */
	origin: string;
	/** The launch address, token included. */
	url: string;
	/** The `Cookie` header a signed-in page sends. */
	cookie: string;
	/** The launch address's token, which a page offers as it opens its socket. */
	token: string;
	agentDir: string;
	/** An empty folder to work in. */
	workDir: string;
	connect(): Promise<Client>;
	close(): Promise<void>;
}

/** Start the server over a fresh agent directory. `prepare` fills the directory before the server reads it. */
export async function start(prepare: (agentDir: string) => void = () => {}): Promise<Harness> {
	const root = mkdtempSync(join(tmpdir(), "pi-gui-test-"));
	const agentDir = join(root, "agent");
	const webDir = join(root, "web");
	const workDir = join(root, "work");
	const programs = join(root, "bin");
	for (const dir of [agentDir, webDir, workDir, programs]) mkdirSync(dir);
	writeFileSync(join(webDir, "index.html"), "<!doctype html><title>pi-gui</title>");
	Object.assign(process.env, { HOME: root, PATH: programs, PI_CODING_AGENT_DIR: agentDir, PI_OFFLINE: "1" });
	prepare(agentDir);

	const hostEntry = fileURLToPath(new URL("./fake-host.ts", import.meta.url));
	const server = await startServer({ port: 0, webDir, hostEntry });
	const origin = new URL(server.url).origin;
	const signIn = await fetch(server.url, { redirect: "manual" });
	const cookie = (signIn.headers.get("set-cookie") ?? "").split(";")[0] as string;
	const token = new URL(server.url).searchParams.get("token") as string;
	return {
		origin,
		url: server.url,
		cookie,
		token,
		agentDir,
		workDir,
		connect: () =>
			new Promise((resolve, reject) => {
				const socket = new WebSocket(`${origin.replace("http", "ws")}/ws`, [token], {
					headers: { Cookie: cookie },
				});
				socket.once("open", () => resolve(new Client(socket)));
				socket.once("error", reject);
			}),
		close: async () => {
			await server.close();
			rmSync(root, { recursive: true, force: true });
		},
	};
}

/** Write a session file as pi writes them: a header, then one user message and one answer per pair of `turns`. */
export function writeSession(
	agentDir: string,
	session: { id: string; cwd: string; name?: string; turns: [string, string][] },
): string {
	const dir = join(agentDir, "sessions", `--${session.cwd.replace(/^\//, "").replaceAll("/", "-")}--`);
	mkdirSync(dir, { recursive: true });
	const timestamp = new Date().toISOString();
	const lines: object[] = [{ type: "session", version: 3, id: session.id, timestamp, cwd: session.cwd }];
	let parentId: string | null = null;
	const add = (entry: object) => {
		const id = `e${lines.length}`;
		lines.push({ ...entry, id, parentId, timestamp });
		parentId = id;
	};
	const usage = {
		input: 10,
		output: 5,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 15,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
	};
	const model = { api: "faux", provider: "faux", model: "faux-1", stopReason: "stop", usage };
	for (const [asked, answered] of session.turns) {
		const said = (role: string, text: string) => ({ role, content: [{ type: "text", text }], timestamp: Date.now() });
		add({ type: "message", message: said("user", asked) });
		add({ type: "message", message: { ...said("assistant", answered), ...model } });
	}
	if (session.name) add({ type: "session_info", name: session.name });
	const file = join(dir, `${timestamp.replace(/[:.]/g, "-")}_${session.id}.jsonl`);
	writeFileSync(file, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
	return file;
}
