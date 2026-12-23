// What the step of a tool without a card of its own shows opened (an extension's, an MCP server's), and of a card
// without a detail: its arguments as JSON, then its pictures and its output, or its error. After the output part of
// Pi Roam's plugins/transcript/call-parts.tsx.

import { imagesOf } from "../model/content.ts";
import { errorText, resultText } from "./call-text.ts";
import type { ToolCardCall } from "./card.ts";
import { CodeBlock } from "./code-block.tsx";
import { CallPictures, ErrorBlock, Note } from "./detail-parts.tsx";
import { messages } from "./messages.ts";

/** `call`'s input and what came of it. */
export function FallbackDetail({ call, place }: ToolCardCall) {
	const input = Object.keys(call.args).length === 0 ? undefined : JSON.stringify(call.args, null, 2);
	const output = call.status === "failed" ? "" : resultText(call).trimEnd();
	const nothing = output === "" && imagesOf(call.content).length === 0 && errorText(call) === undefined;
	return (
		<>
			{input === undefined ? null : <CodeBlock label={messages.input} code={input} language="json" keep="start" />}
			<CallPictures call={call} session={place.session} />
			{output === "" ? null : <CodeBlock label={messages.output} code={output} keep="start" />}
			<ErrorBlock call={call} />
			{!nothing ? null : call.status === "running" ? (
				<Note>{messages.runningNow}</Note>
			) : call.status === "done" || call.status === "failed" ? (
				<Note>{messages.noOutput}</Note>
			) : null}
		</>
	);
}
