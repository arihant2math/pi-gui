// What the steps of grep, find and ls show: the lines the tool found as a Content block, then one quiet line when it
// stopped at a limit; a quiet line alone when it found nothing; its error when it failed.

import type { Call } from "../model/rows.ts";
import { resultDetail, resultText } from "./call-text.ts";
import { CodeBlock } from "./code-block.tsx";
import { ErrorBlock, Note } from "./detail-parts.tsx";
import { messages } from "./messages.ts";

/** What pi ends a listing cut short with, for the model: its limits and how to get more, in brackets. */
const LIMIT_NOTE = /\n\n\[[^\n]*\]$/;

/**
 * `call`'s listing. `none`: the tool's own words for nothing found, said as `nothing` instead; `limit`: the limit it
 * stopped at, in words.
 */
export function ListingDetail(props: {
	readonly call: Call;
	readonly none: string;
	readonly nothing: string;
	readonly limit: string | undefined;
}) {
	const { call, none, nothing, limit } = props;
	if (call.status === "failed") return <ErrorBlock call={call} />;
	// pi gives details only with a listing it cut short.
	const cut = call.details !== undefined;
	const text = resultText(call);
	const lines = cut ? text.replace(LIMIT_NOTE, "") : text;
	if (lines === none) return <Note>{nothing}</Note>;
	if (lines === "") return null;
	const note = limit ?? (resultDetail(call, "truncation") === undefined ? undefined : messages.restCut);
	return (
		<>
			<CodeBlock label={messages.content} code={lines} keep="start" />
			{note === undefined ? null : <Note>{note}</Note>}
		</>
	);
}
