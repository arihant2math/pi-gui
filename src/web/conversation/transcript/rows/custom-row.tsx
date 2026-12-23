// A message an extension shows in the conversation: its type's card where a feature gave it one (`message-cards.ts`),
// else its kind in a quiet line, then its words as Markdown and its pictures. An extension's own drawing of it is a
// terminal's; the page shows what it says.

import { memo } from "react";
import { useConversationPlace } from "../../conversation-place.ts";
import type { RowOf } from "../../model/rows.ts";
import { AnswerMarkdown } from "../answer-markdown.tsx";
import { messageCard } from "../message-cards.ts";
import { Pictures } from "../pictures.tsx";
import styles from "./rows.module.css";

/** An extension's message. */
export const CustomRow = memo(function CustomRow({ row }: { readonly row: RowOf<"custom"> }) {
	const { session } = useConversationPlace();
	const Card = messageCard(row.customType);
	if (Card !== undefined) return <Card row={row} />;
	return (
		<article className={`${styles.custom} ${styles.answer}`} data-transcript-custom={row.customType}>
			<span className={styles.customType}>{row.customType}</span>
			<Pictures images={row.images} session={session} />
			{row.text.trim() === "" ? null : <AnswerMarkdown text={row.text} />}
		</article>
	);
});
