// The Kernel pane's terminal feed: what the session's kernel showed so far (`session.kernelReplay`), then its
// `kernel_output` events, with what the person types and the terminal's size going back. Output is numbered by how
// much came before it, so what arrives between the replay's answer and the terminal's subscribing is neither lost
// nor drawn twice.

import type { SessionEvent } from "../../protocol/session.ts";
import type { TerminalFeed } from "../terminal/terminal.tsx";
import type { Server } from "../transport/server.ts";

type Output = Extract<SessionEvent, { type: "kernel_output" }>;

/**
 * The feed of `session`'s kernel. `onShown` is told whether the terminal has anything to show, once that is known;
 * `onFailed` why what it showed so far couldn't be had.
 */
export function kernelFeed(
	server: Server,
	session: string,
	onShown: (shown: boolean) => void,
	onFailed: (error: unknown) => void,
): TerminalFeed {
	/** How much of the stream the terminal has. */
	let end = 0;
	let draw: ((data: string) => void) | undefined;
	/** Output that came before the terminal subscribed. */
	let early: Output[] = [];
	let unfollow: (() => void) | undefined;

	const take = (output: Output) => {
		if (draw === undefined) {
			early.push(output);
			return;
		}
		const fresh = output.data.slice(Math.max(0, end - output.at));
		if (fresh === "") return;
		end = output.at + output.data.length;
		onShown(true);
		draw(fresh);
	};

	return {
		replay: async () => {
			unfollow?.();
			draw = undefined;
			early = [];
			unfollow = server.on("session.event", (event, of) => {
				// A subagent has a kernel of its own, whose output comes under the subagent's conversation.
				if (of === session && event.conversation === "main" && event.type === "kernel_output") take(event);
			});
			const replay = await server.call("session.kernelReplay", { session }).catch((error: unknown) => {
				onFailed(error);
				throw error;
			});
			end = replay.end;
			onShown(replay.data !== "");
			return replay.data;
		},
		subscribe: (onData) => {
			draw = onData;
			for (const output of early.splice(0)) take(output);
			return () => {
				unfollow?.();
				unfollow = undefined;
				draw = undefined;
			};
		},
		// Keys and sizes for a session that just closed go nowhere, and there is nothing to say about it.
		write: (data) => void server.call("session.kernelInput", { session, data }).catch(() => {}),
		resize: (cols, rows) => void server.call("session.kernelResize", { session, cols, rows }).catch(() => {}),
	};
}
