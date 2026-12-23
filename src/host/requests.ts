// The questions the host has open with the person.

import { randomUUID } from "node:crypto";
import type { UiRequest, UiResponse } from "../protocol/session.ts";
import type { EventBody, UiQuestion } from "./feature.ts";

const CANCELLED: UiResponse = { kind: "cancelled" };

/** Open requests: each is announced, then ends by an answer, its deadline, or its asker's signal. */
export class Requests {
	private readonly open = new Map<string, { request: UiRequest; settle: (response: UiResponse) => void }>();
	private readonly emit: (event: EventBody) => void;
	private readonly changed: () => void;

	/** `emit` pushes an event to the page; `changed` runs whenever a request opens or ends. */
	constructor(emit: (event: EventBody) => void, changed: () => void) {
		this.emit = emit;
		this.changed = changed;
	}

	/** The requests still waiting, oldest first. */
	list(): UiRequest[] {
		return [...this.open.values()].map((entry) => entry.request);
	}

	/** Put a question to the person. */
	ask(question: UiQuestion, options?: { signal?: AbortSignal; timeout?: number }): Promise<UiResponse> {
		const { signal, timeout } = options ?? {};
		if (signal?.aborted) return Promise.resolve(CANCELLED);
		const id = randomUUID();
		const request = { ...question, id, timeoutAt: timeout ? Date.now() + timeout : undefined } as UiRequest;
		return new Promise((resolve) => {
			const cancel = () => settle(CANCELLED);
			const timer = timeout ? setTimeout(cancel, timeout) : undefined;
			const settle = (response: UiResponse) => {
				clearTimeout(timer);
				signal?.removeEventListener("abort", cancel);
				this.open.delete(id);
				this.emit({ type: "ui_dismiss", id });
				this.changed();
				resolve(response);
			};
			signal?.addEventListener("abort", cancel, { once: true });
			this.open.set(id, { request, settle });
			this.emit({ type: "ui_request", request });
			this.changed();
		});
	}

	/** End every open request as cancelled: nobody is left to answer. */
	cancelAll(): void {
		for (const { settle } of [...this.open.values()]) settle(CANCELLED);
	}

	/** The person's answer to the request `id`. */
	respond(id: string, response: UiResponse): void {
		const entry = this.open.get(id);
		if (!entry) throw new Error("That question is no longer open.");
		entry.settle(response);
	}
}
