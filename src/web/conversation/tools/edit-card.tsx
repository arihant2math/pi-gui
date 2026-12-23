// edit's card: "Edited" the file's path. Its step shows its changes as a diff in the file's language
// (`edit-changes.ts`), never the tool's sentence of success ("Successfully replaced 1 block(s)"): the changes say it.
// After Pi Roam's plugins/tools/coding-words.ts (`editWords`) and file-details.tsx.

import { defineToolCard, type ToolCardCall } from "./card.ts";
import { CodeBlock } from "./code-block.tsx";
import { ErrorBlock } from "./detail-parts.tsx";
import { editChanges } from "./edit-changes.ts";
import { fileFailure, fileLabel, fileLanguage } from "./file-words.ts";
import { messages } from "./messages.ts";

defineToolCard("edit", {
	describe: (call, place) => fileLabel(call, place, "edit", messages.edited, messages.editedNothing),
	running: (call, place) => fileLabel(call, place, "edit", messages.editing, messages.editingNothing),
	description: fileFailure,
	summary: messages.editedFiles,
	detail: EditDetail,
});

/** edit's step: its changes, then its error. */
function EditDetail({ call }: ToolCardCall) {
	const changes = editChanges(call);
	return (
		<>
			{changes === undefined ? null : (
				<CodeBlock
					label={messages.changes}
					code={changes.code}
					diff={changes.form}
					language={fileLanguage(call)}
					keep="start"
				/>
			)}
			<ErrorBlock call={call} />
		</>
	);
}
