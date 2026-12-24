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
	/** Whether pi kept only the output's end. */
	readonly cut: boolean;
	/** The file with the whole output, where pi's note of the kept lines names one. */
	readonly fullOutputPath: string | undefined;
}

const STATUS =
	/(?:^|\n\n)(Command (?:exited with code (\d+)|timed out after [^\n]*|aborted|terminated without an exit code))$/;
const CUT_NOTE =
	/\n\n\[Showing (?:lines|last) [^\n]*?\. (?:Full output: ([^\n]+)|Could not save the full output: [^\n]*)\]$/;
const NO_OUTPUT = "(no output)";

/**
 * The result in `text`; `failed`: a status may end it; `cut`: the result's details say that pi kept only the output's
 * end. A command that timed out or was aborted has no details, so before a status pi's note itself says so.
 */
export function bashResult(text: string, failed: boolean, cut: boolean): BashResult {
	const ended = failed ? STATUS.exec(text) : null;
	const written = ended === null ? text : text.slice(0, ended.index);
	const note = cut || ended !== null ? CUT_NOTE.exec(written) : null;
	const output = note === null ? written : written.slice(0, note.index);
	return {
		output: output === NO_OUTPUT ? "" : output,
		status: ended?.[1],
		exitCode: ended?.[2] === undefined ? undefined : Number(ended[2]),
		cut: cut || note !== null,
		fullOutputPath: note?.[1],
	};
}
