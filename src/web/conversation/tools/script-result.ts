// A codemode script's result taken apart: what the script wrote, and why it failed. pi's codemode gives the model a
// header first (how the script ended and its wall time, which the step already says), then the script's texts, then
// for a failed script the error under "Script error:". After Pi Roam's plugins/transcript/codemode-card.ts.

import { joinedTexts } from "./call-text.ts";

/** A script's result. */
export interface ScriptResult {
	/** What the script wrote and returned. */
	readonly output: string;
	/** Why it failed: the error's name, message and stack. */
	readonly error: string | undefined;
}

const HEADER = /^Script (?:completed|failed)\nWall time [\d.]+ seconds\nOutput:\n?$/;
const ERROR = "Script error:\n";

/** The result in a script's `texts`, the text parts of its content; `failed`: one that says no error is the error. */
export function scriptResult(texts: readonly string[], failed: boolean): ScriptResult {
	const written = texts.filter((text, index) => index > 0 || !HEADER.test(text));
	const error = written.findLast((text) => text.startsWith(ERROR));
	const output = joinedTexts(written.filter((text) => text !== error)).trimEnd();
	if (error !== undefined) return { output, error: error.slice(ERROR.length).trimEnd() };
	return failed && output !== "" ? { output: "", error: output } : { output, error: undefined };
}
