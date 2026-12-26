// From Pi Roam (plugins/vcs/comments.tsx), for one person's drafts: no replies, no resolving, and saving is at once.
//
// A person's comments as the diff shows them (`CommentCard`, Elanor's file card) and the form a comment is written in
// (`CommentForm`). A comment says which lines it is on and what it says, as Markdown; its Edit and Remove are in its
// card's head. It is a draft until Send delivers the session's drafts to the agent.

import { CommentIcon } from "@earendil-works/elanor-icons-react/comment";
import { DeleteIcon } from "@earendil-works/elanor-icons-react/delete";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { Button, FileCard, IconButton, Text, TextArea } from "@earendil-works/elanor-react";
import { createContext, type KeyboardEvent, memo, use, useState } from "react";
import { AnswerMarkdown } from "../conversation/index.ts";
import styles from "./changes.module.css";
import { COMMENT_MAX, type Draft, dropDrafts, editDraft } from "./drafts.ts";
import { messages } from "./messages.ts";

/** Disable actions, not the editor: making its ancestors inert would blur it on every background refresh. */
export const StaleReview = createContext(false);

/**
 * Where a comment shows apart from its lines: `outdated`, its file is in the diff but its lines are not any more;
 * `elsewhere`, its file is not in the range shown.
 */
export type Apart = "outdated" | "elsewhere";

/**
 * A draft of `session` under the lines it is on, or `apart` from them, saying where they were: Elanor's `FileCard`,
 * its header the comment's place with Edit and Remove, its media what it says or the form that edits it.
 */
export const CommentCard = memo(function CommentCard({
	comment,
	session,
	apart,
}: {
	readonly comment: Draft;
	readonly session: string;
	readonly apart?: Apart;
}) {
	const stale = use(StaleReview);
	const [editing, setEditing] = useState(false);
	const where = messages.lines(comment.line, comment.endLine);
	return (
		<FileCard.Root className={styles.card} data-changes-comment={comment.id} defaultExpanded>
			<FileCard.Icon>
				<CommentIcon />
			</FileCard.Icon>
			<FileCard.Title>{messages.draft}</FileCard.Title>
			<FileCard.Description>
				{apart === "elsewhere" ? `${comment.path} · ${where}` : where}
				{apart === "outdated" ? ` · ${messages.outdated}` : null}
			</FileCard.Description>
			<FileCard.Actions>
				<IconButton
					aria-label={messages.edit}
					data-changes-edit=""
					density="default"
					disabled={stale}
					hierarchy="tertiary"
					onClick={() => setEditing(true)}
				>
					<EditIcon />
				</IconButton>
				<IconButton
					aria-label={messages.remove}
					data-changes-remove=""
					density="default"
					disabled={stale}
					hierarchy="tertiary"
					onClick={() => dropDrafts(session, [comment.id])}
				>
					<DeleteIcon />
				</IconButton>
			</FileCard.Actions>
			<FileCard.Media showLessLabel={messages.showLess} showMoreLabel={messages.showMore}>
				<div className={styles.cardBody}>
					{apart !== undefined && comment.quote.length > 0 ? (
						<pre className={styles.quote}>{dedented(comment.quote)}</pre>
					) : null}
					{editing ? (
						<CommentForm
							initial={comment.body}
							onClose={() => setEditing(false)}
							onSave={(body) => editDraft(session, comment.id, body)}
						/>
					) : (
						<div className={styles.commentBody}>
							<AnswerMarkdown text={comment.body} />
						</div>
					)}
				</div>
			</FileCard.Media>
		</FileCard.Root>
	);
});

/** `lines` as one text, the indent they share taken off: a quote reads as the code it is from, at its left edge. */
export function dedented(lines: readonly string[]): string {
	const indents = lines.filter((line) => line.trim() !== "").map((line) => /^[\t ]*/.exec(line)![0]);
	let shared = indents[0] ?? "";
	for (const indent of indents) {
		let common = 0;
		while (common < shared.length && shared[common] === indent[common]) common++;
		shared = shared.slice(0, common);
	}
	return lines.map((line) => (line.startsWith(shared) ? line.slice(shared.length) : line.trimStart())).join("\n");
}

/**
 * The form a comment is written in: its text, Cancel and Save (Ctrl or Command with Enter saves too). Each opening
 * owns its text. Without `onSave` (the lines it was for are gone) the text can still be copied, not saved.
 */
export function CommentForm({
	initial = "",
	heading,
	onSave,
	onClose,
}: {
	readonly initial?: string;
	readonly heading?: string;
	readonly onSave: ((body: string) => void) | undefined;
	readonly onClose: () => void;
}) {
	const [text, setText] = useState(initial);
	const stale = use(StaleReview);
	const body = text.trim();
	const blocked = stale || onSave === undefined || body === "";
	const save = () => {
		if (blocked) return;
		onSave(body);
		onClose();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
		event.preventDefault();
		save();
	};
	return (
		<div className={styles.form} data-changes-comment-form="">
			{heading === undefined ? null : <Text className={styles.formHeading}>{heading}</Text>}
			<TextArea
				aria-label={messages.commentLabel}
				autoFocus
				data-changes-comment-text=""
				maxLength={COMMENT_MAX}
				onKeyDown={onKeyDown}
				onValueChange={(value: string) => setText(value)}
				placeholder={messages.commentLabel}
				value={text}
			/>
			<div className={styles.formActions}>
				<Button className={styles.cancel} density="compact" disabled={stale} hierarchy="tertiary" onClick={onClose}>
					{messages.cancel}
				</Button>
				<Button data-changes-comment-save="" density="compact" disabled={blocked} onClick={save}>
					{messages.save}
				</Button>
			</div>
		</div>
	);
}
