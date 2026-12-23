// read's card: "Read" the file's path, described by the lines it read. Its step has no input (its words name the
// file): the content in the file's language, a picture for a picture. After Pi Roam's plugins/tools/coding-words.ts
// (`readWords`).

import { imagesOf } from "../model/content.ts";
import type { Call } from "../model/rows.ts";
import { numberArg, resultText } from "./call-text.ts";
import { defineToolCard, type ToolCardCall } from "./card.ts";
import { CodeBlock } from "./code-block.tsx";
import { CallPictures, ErrorBlock, Note } from "./detail-parts.tsx";
import { fileFailure, fileLabel, fileLanguage } from "./file-words.ts";
import { messages } from "./messages.ts";

/** The lines a read asked for (`offset` 1-based, `limit` lines); none when it read the whole file. */
function range(call: Call): string | undefined {
	const offset = numberArg(call, "offset");
	const limit = numberArg(call, "limit");
	if (limit === undefined) return offset === undefined ? undefined : messages.readFrom(offset);
	const from = offset ?? 1;
	return messages.readLines(from, from + limit - 1);
}

defineToolCard("read", {
	describe: (call, place) => fileLabel(call, place, "read", messages.read, messages.readNothing),
	running: (call, place) => fileLabel(call, place, "read", messages.reading, messages.readingNothing),
	description: (call, place) => fileFailure(call, place) ?? range(call),
	summary: messages.readFiles,
	detail: ReadDetail,
});

/**
 * What pi ends a read cut short with, for the model: the lines it shows of the file's (cut at its own limit), or how
 * many more the file has (cut at the call's), each with how to read on.
 */
const CUT_NOTE =
	/\n\n\[(?:Showing lines (\d+)-(\d+) of (\d+)[^\]\n]*|\d+ more lines in file)\. Use offset=\d+ to continue\.\]$/;

/** read's step: the file's content, or its picture, then the lines shown of a file cut at pi's limit. */
function ReadDetail({ call, place }: ToolCardCall) {
	if (call.status === "failed") return <ErrorBlock call={call} />;
	if (imagesOf(call.content).length > 0) return <CallPictures call={call} session={place.session} />;
	const text = resultText(call);
	const note = CUT_NOTE.exec(text);
	const content = note === null ? text : text.slice(0, note.index);
	if (content === "") return call.status === "done" ? <Note>{messages.emptyFile}</Note> : null;
	return (
		<>
			<CodeBlock label={messages.content} code={content} language={fileLanguage(call)} keep="start" />
			{note?.[1] === undefined ? null : (
				<Note>{messages.linesOf(Number(note[1]), Number(note[2]), Number(note[3]))}</Note>
			)}
		</>
	);
}
