// A sign-in as its sheet shows it: the state that the steps the server relays (`global.login` events) add up to.
// Pure: `stepped` takes one event, `answered` the person's own answer.

import type { LoginEvent } from "../../../protocol/methods.ts";
import type { ModelRef, UiRequest } from "../../../protocol/session.ts";

/** A sign-in going on, over, or failed. */
export interface SignIn {
	phase: "going" | "done" | "failed";
	/** The page to sign in on. */
	page: { url: string; instructions: string | undefined } | undefined;
	/** A code to enter on a page. */
	device: { url: string; code: string } | undefined;
	/** What the provider said along the way. */
	notes: { message: string; links: { label: string; url: string }[] }[];
	/** What it is doing, the latest last. */
	progress: string[];
	/** The questions waiting for the person, oldest first. */
	prompts: UiRequest[];
	/** Whether the person has answered one: what follows is the provider's turn. */
	answered: boolean;
	/** Why it failed. */
	error: string | undefined;
	/** After a sign-in: the model that became the default with it. */
	model: ModelRef | undefined;
}

/** A sign-in that has started and said nothing yet. */
export const STARTED: SignIn = {
	phase: "going",
	page: undefined,
	device: undefined,
	notes: [],
	progress: [],
	prompts: [],
	answered: false,
	error: undefined,
	model: undefined,
};

/** `flow` after `event`. A sign-in that is over takes no more. */
export function stepped(flow: SignIn, event: LoginEvent): SignIn {
	if (flow.phase !== "going") return flow;
	switch (event.type) {
		case "auth_url":
			return { ...flow, page: { url: event.url, instructions: event.instructions } };
		case "device_code":
			return { ...flow, device: { url: event.url, code: event.code } };
		case "info":
			return { ...flow, notes: [...flow.notes, { message: event.message, links: event.links }] };
		case "progress":
			return { ...flow, progress: [...flow.progress, event.message] };
		case "prompt":
			return { ...flow, prompts: [...flow.prompts, event.request] };
		case "prompt_dismiss":
			// A question can end without the person: the browser came back before a code was pasted.
			return without(flow, event.id);
		case "done":
			return {
				...flow,
				phase: event.error === undefined ? "done" : "failed",
				prompts: [],
				error: event.error,
				model: event.model,
			};
	}
}

function without(flow: SignIn, id: string): SignIn {
	const prompts = flow.prompts.filter((prompt) => prompt.id !== id);
	return prompts.length === flow.prompts.length ? flow : { ...flow, prompts };
}

/** `flow` once the person answered the question `id`. */
export function answered(flow: SignIn, id: string): SignIn {
	return { ...without(flow, id), answered: true };
}
