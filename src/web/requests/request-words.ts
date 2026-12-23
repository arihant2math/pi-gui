// A request's words as its card says them: the question, and what stands under it.

import type { UiRequest } from "../../protocol/session.ts";

/**
 * The question (the title's first line) and the lines under it: the rest of the title, then a confirmation's message
 * or a form's reason.
 */
export function requestWords(request: UiRequest): { question: string; detail: string | undefined } {
	const [question = "", ...rest] = request.title.trim().split("\n");
	const own = request.kind === "confirm" ? request.message : request.kind === "form" ? request.reason : undefined;
	const detail = [rest.join("\n").trim(), own?.trim()].filter(Boolean).join("\n\n");
	return { question, detail: detail === "" ? undefined : detail };
}
