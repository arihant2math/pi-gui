// A codemode script's result taken apart: what the script wrote, why it failed, and the background task it goes on
// as. codemode gives the model a header first (how the script ended and its wall time, which the step already says),
// then the script's texts, then for a failed script the error under "Script error:", and for one still running at
// its timeout a note naming the task it continues as. The texts may come joined in one part. After Pi Roam's
// plugins/transcript/codemode-card.ts.

import { joinedTexts } from "./call-text.ts";

/** A script's result. */
export interface ScriptResult {
	/** What the script wrote and returned. */
	readonly output: string;
	/** Why it failed: the error's name, message and stack. */
	readonly error: string | undefined;
	/** The background task it continues as, when it was still running at its timeout. */
	readonly task: string | undefined;
}

const HEADER = /^Script (?:completed|failed|moved to the background)\nWall time [\d.]+ seconds\nOutput:\n?/;
const ERROR = /(?:^|\n)Script error:\n/;
const CONTINUES = /(?:^|\n)\[Still running; it continues as background task "([^"]+)"\. [^\n]*\]$/;

/** The result in a script's `texts`, the text parts of its content; `failed`: one that says no error is the error. */
export function scriptResult(texts: readonly string[], failed: boolean): ScriptResult {
	const written = joinedTexts(texts).replace(HEADER, "").trimEnd();
	const moved = CONTINUES.exec(written);
	if (moved) return { output: written.slice(0, moved.index).trimEnd(), error: undefined, task: moved[1] };
	const error = [...written.matchAll(new RegExp(ERROR, "g"))].at(-1);
	if (error) {
		return {
			output: written.slice(0, error.index).trimEnd(),
			error: written.slice(error.index + error[0].length),
			task: undefined,
		};
	}
	return failed && written !== ""
		? { output: "", error: written, task: undefined }
		: { output: written, error: undefined, task: undefined };
}
