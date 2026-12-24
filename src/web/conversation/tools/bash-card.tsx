// bash's card: "Ran" a command, or "Searched" for a search command (`rg`, `grep`, `find` …), named by its first line;
// described by its output's last line; a failure named by its exit code or how it ended. Its step is one terminal
// block: the command after its prompt, then the output as written, without its colours. After Pi Roam's plugins/tools/
// coding-words.ts (`bashWords`) and command-detail.tsx, over pi's result text (`bash-result.ts`).

import type { Call } from "../model/rows.ts";
import { type BashResult, bashResult } from "./bash-result.ts";
import { firstLine, lastLine, resultDetail, resultText, stringArg } from "./call-text.ts";
import { defineToolCard, type Label, type ToolCardCall } from "./card.ts";
import { CodeBlock } from "./code-block.tsx";
import { FailureLine, Note } from "./detail-parts.tsx";
import { messages } from "./messages.ts";

/** Commands that search: they read as "Searched". */
const SEARCH = /^\s*(rg|grep|egrep|fgrep|find|fd|ag|ack)(\s|$)/;

function commandLabel(call: Call, verb: string, search: string): Label {
	const command = firstLine(stringArg(call, "command") ?? "") ?? "";
	return SEARCH.test(command)
		? { kind: "search", verb: search, object: command, code: true }
		: { kind: "command", verb, object: command, code: true };
}

function resultOf(call: Call): BashResult {
	const cut = resultDetail(call, "truncation") !== undefined;
	return bashResult(resultText(call), call.status === "failed", cut);
}

const TIMED_OUT = /^Command timed out\b/;
const ABORTED = /^Command aborted$/;

defineToolCard("bash", {
	describe: (call) => commandLabel(call, messages.ran, messages.searched),
	running: (call) => commandLabel(call, messages.running, messages.searching),
	// Without output none: how a failed command ended is at its title's end.
	description: (call) => lastLine(resultOf(call).output) ?? "",
	failure: (call) => {
		const { exitCode, status = "" } = resultOf(call);
		if (exitCode !== undefined) return messages.exitCode(exitCode);
		if (TIMED_OUT.test(status)) return messages.timedOut;
		return ABORTED.test(status) ? messages.aborted : undefined;
	},
	summary: messages.ranCommands,
	detail: BashDetail,
});

/** bash's call as a terminal block, then how it ended where its failure's word says less, then its output's file. */
function BashDetail({ call }: ToolCardCall) {
	const command = stringArg(call, "command") ?? "";
	const { output, status, exitCode, cut, fullOutputPath } = resultOf(call);
	const spilled = resultDetail(call, "fullOutputPath") ?? fullOutputPath;
	return (
		<>
			<CodeBlock
				label={messages.terminal}
				code={output}
				keep="end"
				prompt={command}
				error={call.status === "failed"}
				copy={output === "" ? `$ ${command}` : `$ ${command}\n${output}`}
			/>
			{status === undefined || exitCode !== undefined || ABORTED.test(status) ? null : (
				<FailureLine>{status}</FailureLine>
			)}
			{typeof spilled === "string" ? (
				<Note>{messages.fullOutput(spilled)}</Note>
			) : cut ? (
				<Note>{messages.outputStartCut}</Note>
			) : null}
		</>
	);
}
