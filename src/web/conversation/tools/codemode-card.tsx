// codemode's card: "Ran a script" with the count of its calls, or the words of the call that speaks for it where all
// its calls are of one family (`speakerOf`: "Showed Release plan"), described by why it failed or the background task
// it goes on as, else by what it is for (its first line when that is a comment). Its step shows the script, with the way
// to the Kernel pane where it ran, the calls it made (`nested-calls.tsx`), then its output without pi's header
// (`script-result.ts`). After Pi Roam's plugins/transcript/codemode-card.ts and script-detail.tsx.

import { Button } from "@earendil-works/elanor-react";
import { usePanes } from "../../panes/panes.ts";
import type { Call } from "../model/rows.ts";
import { firstLine, resultDetail, resultTexts, stringArg } from "./call-text.ts";
import { type CallPlace, defineToolCard, type Label, type ToolCardCall } from "./card.ts";
import { CodeBlock } from "./code-block.tsx";
import styles from "./codemode-card.module.css";
import { CallPictures, Note, Part } from "./detail-parts.tsx";
import { messages } from "./messages.ts";
import { NestedCalls } from "./nested-calls.tsx";
import { type ScriptResult, scriptResult } from "./script-result.ts";
import { callLabel, speakerOf } from "./words.ts";

function label(call: Call, place: CallPlace, verb: string): Label {
	const count = call.nested.length;
	const speaker = speakerOf(call);
	const words: Label = speaker === undefined ? { kind: "script", verb } : callLabel(speaker, place);
	// One call that speaks for its script says it all.
	return count === 0 || (speaker !== undefined && count === 1) ? words : { ...words, extra: messages.calls(count) };
}

function resultOf(call: Call): ScriptResult {
	return scriptResult(resultTexts(call), call.status === "failed");
}

/** The line that sets a script's options, which says nothing of what it is for. */
const OPTIONS = /^\/\/\s*@options\b/;

/** What a script is for: its first line when that is a comment (`// …`). */
function purpose(call: Call): string | undefined {
	const first = (stringArg(call, "code") ?? "")
		.split("\n")
		.map((line) => line.trim())
		.find((line) => line !== "" && !OPTIONS.test(line));
	return first?.startsWith("//") ? first.replace(/^\/\/\s*/, "") : undefined;
}

defineToolCard("codemode", {
	describe: (call, place) => label(call, place, messages.ranScript),
	running: (call, place) => label(call, place, messages.runningScript),
	description: (call) => {
		const { error, task } = resultOf(call);
		return firstLine(error ?? "") ?? (task === undefined ? purpose(call) : messages.continuesAs(task));
	},
	summary: messages.ranScripts,
	detail: ScriptDetail,
});

/** The way from a script's step to the terminal it ran in: the Kernel pane, which never opens by itself. */
function ShowInKernel() {
	const panes = usePanes();
	return (
		<Button
			className={styles.showInKernel}
			data-tools-show-in-kernel=""
			density="compact"
			hierarchy="tertiary"
			onClick={() => panes.open("kernel")}
		>
			{messages.showInKernel}
		</Button>
	);
}

/** codemode's step: the script, its calls, its output and pictures, its error, then where its whole output is. */
function ScriptDetail({ call, place }: ToolCardCall) {
	const code = stringArg(call, "code");
	const { output, error } = resultOf(call);
	const failed = call.nested.filter((nested) => nested.status === "failed").length;
	const spilled = resultDetail(call, "fullOutputPath");
	return (
		<>
			{code === undefined ? null : (
				<CodeBlock label={messages.script} code={code} language="typescript" keep="start" />
			)}
			<ShowInKernel />
			{call.nested.length === 0 ? null : (
				<Part label={messages.calls(call.nested.length, failed)}>
					<NestedCalls calls={call.nested} place={place} />
				</Part>
			)}
			{output === "" ? null : <CodeBlock label={messages.output} code={output} keep="end" />}
			<CallPictures call={call} session={place.session} />
			{error === undefined ? null : <CodeBlock label={messages.error} code={error} keep="start" error />}
			{typeof spilled === "string" ? <Note>{messages.fullOutput(spilled)}</Note> : null}
		</>
	);
}
