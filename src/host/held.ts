// What the person sends while pi compacts or summarizes a branch. pi takes no prompt then, so the host keeps the
// messages and sends them when that is over, as pi's terminal UI does.

import type { ImageContent } from "@earendil-works/pi-ai";
import type { AgentSession } from "@earendil-works/pi-coding-agent";

/** A message that waits. */
export interface HeldMessage {
	text: string;
	images: ImageContent[];
	behavior: "steer" | "followUp";
}

/** The messages a host holds for its session. */
export class Held {
	private messages: HeldMessage[] = [];

	add(message: HeldMessage): void {
		this.messages.push(message);
	}

	clear(): void {
		this.messages = [];
	}

	/** The texts held for one of pi's two queues. */
	texts(behavior: HeldMessage["behavior"]): string[] {
		return this.messages.filter((message) => message.behavior === behavior).map((message) => message.text);
	}

	/** Take out the message at `index` among those held for one of pi's two queues. */
	remove(behavior: HeldMessage["behavior"], index: number): void {
		const message = this.messages.filter((each) => each.behavior === behavior)[index];
		this.messages = this.messages.filter((each) => each !== message);
	}

	/**
	 * Send what is held: the first message starts a run and the rest queue behind it, or all of them queue into the
	 * run a compaction is about to retry. The promise of the run that is started is handed to `started`.
	 */
	async release(session: AgentSession, intoRetry: boolean, started: (run: Promise<void>) => void): Promise<void> {
		const messages = this.messages;
		this.messages = [];
		for (const [index, { text, images, behavior }] of messages.entries()) {
			if (index === 0 && !intoRetry) {
				started(session.prompt(text, { images, streamingBehavior: behavior, source: "interactive" }));
			} else if (behavior === "followUp") await session.followUp(text, images);
			else await session.steer(text, images);
		}
	}
}
