// The process of one open session. The server starts it with `fork()`, in the session's folder, and the two speak
// `protocol/host.ts` over the fork's channel: `start` first, then requests one way and events the other.

import { enableCompileCache } from "node:module";
import type { FromHost, ToHost } from "../protocol/host.ts";

// Before pi's code loads, as pi's own command line has it: without the cache every session opened compiles all of it
// anew. Set here and not in the environment, where the programs the agent runs would inherit it.
enableCompileCache();
const { Host } = await import("./host.ts");

// What pi's own entry points set, so that programs the agent starts can tell they run under pi.
process.env.AI_AGENT = "pi";
process.env.PI_CODING_AGENT = "true";

/**
 * Takes the error of a message that could not be sent, which without a taker would end the process as failed. Such a
 * message has no reader: the server is gone, and `disconnect` ends this process in order.
 */
function unsent(): void {}

function send(message: FromHost): void {
	try {
		process.send?.(message, undefined, undefined, unsent);
	} catch {
		// A tool may put into its result what the channel cannot copy, a function for one. JSON drops it.
		process.send?.(JSON.parse(JSON.stringify(message)), undefined, undefined, unsent);
	}
}

/** How long the session gets to end in order. Whoever stops this process kills it after five seconds. */
const END_WITHIN = 4000;

let ending = false;

/**
 * Dispose the session and leave. A second call, a signal during the first, changes nothing. A session that does not
 * end leaves all the same: its stopper may itself be gone by then, and nobody else would ever end this process.
 */
async function end(code: number): Promise<void> {
	if (ending) return;
	ending = true;
	setTimeout(() => process.exit(code), END_WITHIN).unref();
	await host.dispose();
	process.exit(code);
}

const host = new Host(send, () => void end(0));

async function receive(message: ToHost): Promise<void> {
	switch (message.type) {
		case "start":
			try {
				await host.start(message.start);
				// A subagent's host lives for one prompt and says when that is over; its parent stops it then.
				if (message.start.kind === "subagent") {
					await host.runOnce(message.start.prompt);
					send({ type: "done" });
				}
			} catch (error) {
				// A host without a session is of no use; the server reads why from its last words.
				console.error(error instanceof Error ? error.message : error);
				process.exit(1);
			}
			break;
		case "request":
			send({ type: "response", response: await host.request(message.request) });
			break;
		case "answer":
			host.answered(message.answer);
			break;
		case "changed":
			await host.changed(message.what).catch((error: Error) => host.notify(error.message, "error"));
			break;
		case "watched":
			host.setWatched(message.watched);
			break;
	}
}

process.on("message", (message: ToHost) => void receive(message));

// The server is gone or done with this session.
process.on("disconnect", () => void end(0));
process.on("SIGTERM", () => void end(143));
process.on("SIGHUP", () => void end(129));
