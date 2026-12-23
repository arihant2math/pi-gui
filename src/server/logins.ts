// Sign-ins in progress. pi's login asks and tells through callbacks; each becomes a step the page shows, and the
// page's answers go back into the login.

import { randomUUID } from "node:crypto";
import type { AuthEvent, AuthPrompt } from "@earendil-works/pi-ai";
import { CredentialSynchronizationError, type ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { LoginEvent } from "../protocol/methods.ts";
import type { ModelRef, UiRequest, UiResponse } from "../protocol/session.ts";
import { type Page, push } from "./page.ts";

interface Flow {
	page: Page;
	abort: AbortController;
	/** The questions the page has not answered yet, by their id. */
	prompts: Map<string, (response: UiResponse) => void>;
}

/** The words pi's own flows end on when the person gives up. */
const cancelled = "Login cancelled";

function stepOf(event: AuthEvent): LoginEvent {
	switch (event.type) {
		case "auth_url":
			return { type: "auth_url", url: event.url, instructions: event.instructions };
		case "device_code":
			return { type: "device_code", url: event.verificationUri, code: event.userCode };
		case "info": {
			const links = (event.links ?? []).map(({ url, label }) => ({ url, label: label ?? url }));
			return { type: "info", message: event.message, links };
		}
		case "progress":
			return { type: "progress", message: event.message };
	}
}

function requestOf(id: string, prompt: AuthPrompt): UiRequest {
	if (prompt.type === "select") {
		const options = prompt.options.map((option) => option.label);
		return { id, timeoutAt: undefined, kind: "select", title: prompt.message, options };
	}
	const secret = prompt.type === "secret";
	return { id, timeoutAt: undefined, kind: "input", title: prompt.message, placeholder: prompt.placeholder, secret };
}

/** What pi's prompt wants back for the page's answer: text as typed, a choice by its id. */
function answerOf(prompt: AuthPrompt, value: unknown): string {
	if (prompt.type !== "select") return String(value);
	return prompt.options.find((option) => option.label === value)?.id ?? String(value);
}

/** The sign-ins the pages have started. */
export class Logins {
	private readonly runtime: ModelRuntime;
	private readonly deviceId: () => string;
	private readonly signedIn: (provider: string) => Promise<ModelRef | undefined>;
	private readonly flows = new Map<string, Flow>();

	/**
	 * `deviceId` names this installation to providers that ask; `signedIn` hears of each stored sign-in and answers
	 * the model that became the default with it, if one did.
	 */
	constructor(
		runtime: ModelRuntime,
		deviceId: () => string,
		signedIn: (provider: string) => Promise<ModelRef | undefined>,
	) {
		this.runtime = runtime;
		this.deviceId = deviceId;
		this.signedIn = signedIn;
	}

	/** Start a sign-in for a page and answer its flow id; the steps follow as `global.login` events. */
	start(page: Page, provider: string, method: "oauth" | "api_key"): string {
		const id = randomUUID();
		const flow: Flow = { page, abort: new AbortController(), prompts: new Map() };
		this.flows.set(id, flow);
		const tell = (event: LoginEvent) => page.send(push("global.login", { flow: id, event }));
		let asked = 0;
		const ask = (prompt: AuthPrompt) =>
			new Promise<string>((resolve, reject) => {
				const promptId = String(++asked);
				// A step can end without the person, as when the browser's redirect arrives before a pasted code.
				const dismiss = () => {
					flow.prompts.delete(promptId);
					tell({ type: "prompt_dismiss", id: promptId });
					reject(new Error(cancelled));
				};
				prompt.signal?.addEventListener("abort", dismiss, { once: true });
				flow.prompts.set(promptId, (response) => {
					flow.prompts.delete(promptId);
					prompt.signal?.removeEventListener("abort", dismiss);
					if (response.kind === "cancelled") reject(new Error(cancelled));
					else resolve(answerOf(prompt, response.value));
				});
				tell({ type: "prompt", request: requestOf(promptId, prompt) });
			});
		const finish = (error: string | undefined, model?: ModelRef) => {
			this.flows.delete(id);
			tell({ type: "done", error, model });
		};
		// Not before the page has the flow's id: a step that arrived first would belong to no flow it knows.
		setImmediate(() => {
			const interaction = {
				signal: flow.abort.signal,
				prompt: ask,
				notify: (event: AuthEvent) => tell(stepOf(event)),
			};
			this.runtime.login(provider, method, interaction, { getDeviceId: this.deviceId }).then(
				async () => finish(undefined, await this.signedIn(provider).catch(() => undefined)),
				(error: Error) => {
					// The sign-in was stored; only this process's view of the models could not follow.
					if (error instanceof CredentialSynchronizationError) void this.signedIn(provider).catch(() => {});
					finish(flow.abort.signal.aborted || error.message === cancelled ? undefined : error.message);
				},
			);
		});
		return id;
	}

	/** Take the page's answer to a question of a sign-in. */
	respond(flow: string, id: string, response: UiResponse): void {
		this.flows.get(flow)?.prompts.get(id)?.(response);
	}

	/** Give a sign-in up. */
	cancel(flow: string): void {
		const found = this.flows.get(flow);
		if (!found) return;
		found.abort.abort();
		for (const answer of [...found.prompts.values()]) answer({ kind: "cancelled" });
	}

	/** A page is gone: its sign-ins have nobody to ask. */
	drop(page: Page): void {
		for (const [id, flow] of this.flows) if (flow.page === page) this.cancel(id);
	}
}
