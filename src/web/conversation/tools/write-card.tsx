// write's card: "Wrote" the file's path. Its step shows the content it was given in the file's language, as far as it
// is written while its arguments come. After Pi Roam's plugins/tools/coding-words.ts (`writeWords`) and
// file-details.tsx.

import { stringArg } from "./call-text.ts";
import { defineToolCard, type ToolCardCall } from "./card.ts";
import { CodeBlock } from "./code-block.tsx";
import { ErrorBlock } from "./detail-parts.tsx";
import { fileFailure, fileLabel, fileLanguage } from "./file-words.ts";
import { messages } from "./messages.ts";

defineToolCard("write", {
	describe: (call, place) => fileLabel(call, place, "edit", messages.wrote, messages.wroteNothing),
	running: (call, place) => fileLabel(call, place, "edit", messages.writing, messages.writingNothing),
	description: fileFailure,
	summary: messages.wroteFiles,
	detail: WriteDetail,
});

/** write's step: its content, then its error. */
function WriteDetail({ call }: ToolCardCall) {
	const content = stringArg(call, "content");
	return (
		<>
			{content === undefined ? null : (
				<CodeBlock label={messages.content} code={content} language={fileLanguage(call)} keep="start" />
			)}
			<ErrorBlock call={call} />
		</>
	);
}
