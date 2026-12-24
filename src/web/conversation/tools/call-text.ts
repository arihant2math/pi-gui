// What a call's arguments and result say as text, read at a trust boundary: the arguments are a model's, the result a
// tool's.

import { plainText } from "../model/plain-text.ts";
import type { Call } from "../model/rows.ts";

/** A text argument of `call`, if it is text. */
export function stringArg(call: Call, name: string): string | undefined {
	const value = call.args[name];
	return typeof value === "string" ? value : undefined;
}

/** A number argument of `call`, if it is a number. */
export function numberArg(call: Call, name: string): number | undefined {
	const value = call.args[name];
	return typeof value === "number" ? value : undefined;
}

/** `texts` as one, each on lines of its own. */
export function joinedTexts(texts: readonly string[]): string {
	return texts.map((text, index) => (index === texts.length - 1 || text.endsWith("\n") ? text : `${text}\n`)).join("");
}

/** The text parts of what `call` gave so far, without a terminal's colours. */
export function resultTexts(call: Call): readonly string[] {
	return call.content.flatMap((part) => (part.type === "text" ? [plainText(part.text)] : []));
}

/** The text `call` gave so far: its text parts, each on lines of its own. */
export function resultText(call: Call): string {
	return joinedTexts(resultTexts(call));
}

/** Whether `call` is still under way: its arguments being written, or running. */
export function isGoing(call: Call): boolean {
	return call.status === "writing" || call.status === "running";
}

/** A failed call's error as its tool worded it; none for any other call or a failure without words. */
export function errorText(call: Call): string | undefined {
	if (call.status !== "failed") return undefined;
	const text = resultText(call).trim();
	return text === "" ? undefined : text;
}

/** A text's first non-empty line, trimmed; none for a text without one. */
export function firstLine(text: string): string | undefined {
	return text
		.split("\n")
		.find((line) => line.trim() !== "")
		?.trim();
}

/** A text's last non-empty line, trimmed: a command's result. */
export function lastLine(text: string): string | undefined {
	return text
		.split("\n")
		.findLast((line) => line.trim() !== "")
		?.trim();
}

/** A property of the tool's own details of `call`'s result, which may be anything. */
export function resultDetail(call: Call, name: string): unknown {
	const { details } = call;
	return typeof details === "object" && details !== null ? (details as Record<string, unknown>)[name] : undefined;
}
