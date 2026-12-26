// A host that owns no pi session but speaks the host protocol, so the supervisor can be tested alone.
//
// It answers a snapshot of its session file, and a few methods stand for what a real host does: `session.prompt`
// pushes an event and a summary, with "/switch" replaces the session as an extension's command may, or with "/ask"
// asks the server what follows and says its answer as a notice; `session.fork` has the server start another;
// `session.reload` makes the host fall over. So does a request before the host said it is ready, as it does a real
// one.
// It has no work of its own, so it says it is idle as soon as the last page stops following it.

import { SessionManager } from "@earendil-works/pi-coding-agent";
import { appendSettled } from "../../src/host/settled.ts";
import { emptyState, readSnapshot } from "../../src/host/snapshot.ts";
import type { FromHost, ToHost } from "../../src/protocol/host.ts";
import type { SessionSnapshot } from "../../src/protocol/session.ts";

const send = (message: FromHost) => process.send?.(message);
let snapshot: SessionSnapshot;
let ready = false;
let watched = false;

process.on("message", async (message: ToHost) => {
	if (message.type === "start") {
		const { start } = message;
		if (start.kind === "open") snapshot = await readSnapshot(start.file);
		else if (start.kind === "import") snapshot = await readSnapshot(start.path);
		else if (start.kind === "fork") {
			const source = await readSnapshot(start.file);
			snapshot = { ...source, sessionId: `${source.sessionId}-fork`, file: undefined };
		} else {
			snapshot = {
				sessionId: "made-by-the-fake-host",
				conversation: "main",
				file: undefined,
				cwd: process.cwd(),
				header: undefined,
				entries: [],
				leafId: null,
				state: emptyState(),
				streaming: undefined,
				toolCalls: [],
				requests: [],
				seq: 0,
				live: false,
			};
		}
		snapshot.live = true;
		ready = true;
		send({ type: "ready", session: snapshot.sessionId, file: snapshot.file, cwd: snapshot.cwd });
		return;
	}
	if (message.type === "watched") {
		if (watched && !message.watched) send({ type: "idle" });
		watched = message.watched;
	}
	if (message.type === "answer") {
		const session = snapshot.sessionId;
		const said = JSON.stringify(message.answer);
		const data = { conversation: "main", seq: 1, type: "notify", level: "info", message: said } as const;
		send({ type: "push", push: { event: "session.event", session, data } });
	}
	if (message.type !== "request") return;
	if (!ready) throw new Error("The session hasn't started.");
	const { id, method, params } = message.request;
	const answer = (result: unknown) => send({ type: "response", response: { id, ok: true, result } as never });
	switch (method) {
		case "session.snapshot":
			return answer(snapshot);
		case "session.systemPrompt":
			return answer({ text: "said by the fake host" });
		case "session.prompt": {
			const { text } = params as { text: string };
			const session = snapshot.sessionId;
			if (text === "/switch") {
				const to = `${session}-switched`;
				send({ type: "replaced", to, request: id });
				snapshot = { ...snapshot, sessionId: to, file: undefined };
				return answer({ disposition: "started" });
			}
			if (text.startsWith("/ask ")) {
				send({ type: "ask", id, ...JSON.parse(text.slice(5)) });
				return answer({ disposition: "started" });
			}
			send({ type: "summary", summary: { id: session, status: "working" } });
			const data = { conversation: "main", seq: 1, type: "notify", level: "info", message: text } as const;
			send({ type: "push", push: { event: "session.event", session, data } });
			return answer({ disposition: "started" });
		}
		case "session.fork": {
			const { entryId } = params as { entryId: string };
			const start = { kind: "fork", file: snapshot.file, cwd: snapshot.cwd, leafId: entryId };
			return answer({ cancelled: false, session: undefined, editorText: "Hello", start });
		}
		case "session.setSettled": {
			const { settled } = params as { settled: boolean };
			appendSettled(SessionManager.open(snapshot.file as string), settled);
			return answer(null);
		}
		case "session.reload":
			console.error("the fake host fell over");
			process.exit(3);
			break;
		default:
			send({ type: "response", response: { id, ok: false, error: "The fake host has no such method." } });
	}
});
