// pi's bash tool's result text taken apart: the command's output, and how the command ended when not well. pi writes
// both into one text for the model: the output (or "(no output)"), a note in brackets when it kept only the output's
// end, then after a blank line the status of a command that failed.

/** A command's result. */
export interface BashResult {
	/** What the command wrote, as written. */
	readonly output: string;
	/** How a failed command ended, in pi's words: "Command exited with code 1". */
	readonly status: string | undefined;
	readonly exitCode: number | undefined;
}

const STATUS =
	/(?:^|\n\n)(Command (?:exited with code (\d+)|timed out after [^\n]*|aborted|terminated without an exit code))$/;
const CUT_NOTE = /\n\n\[Showing [^\n]*\]$/;
const NO_OUTPUT = "(no output)";

/** The result in `text`; `failed`: a status may end it; `cut`: a note of the kept lines may end the output. */
export function bashResult(text: string, failed: boolean, cut: boolean): BashResult {
	const ended = failed ? STATUS.exec(text) : null;
	const written = ended === null ? text : text.slice(0, ended.index);
	const output = cut ? written.replace(CUT_NOTE, "") : written;
	return {
		output: output === NO_OUTPUT ? "" : output,
		status: ended?.[1],
		exitCode: ended?.[2] === undefined ? undefined : Number(ended[2]),
	};
}
