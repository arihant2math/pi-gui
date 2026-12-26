// A person's sent review comments in the transcript, after Pi Roam's plugins/vcs/sent-row.tsx: the message the host
// makes of them (`host/review.ts`) drawn as the person's own, in a bubble at the end side, a comment each: its file
// and lines, the lines' text as the person saw them, and what they say. The agent reads the message's text; the page
// draws its details.

import { Message, Text } from "@earendil-works/elanor-react";
import { memo } from "react";
import type { Review } from "../../protocol/changes.ts";
import { AnswerMarkdown, defineMessageCard, type RowOf } from "../conversation/index.ts";
import rows from "../conversation/transcript/rows/rows.module.css";
import styles from "./changes.module.css";
import { dedented } from "./comments.tsx";
import { messages } from "./messages.ts";

/** The custom messages that carry a review, as the host names them. */
const REVIEW_TYPE = "pi-gui:review";

/** The comments of a message's details, where it holds a review. */
function commentsOf(details: unknown): Review["comments"] {
	const comments = (details as Partial<Review> | null | undefined)?.comments;
	return Array.isArray(comments) ? comments : [];
}

/** A person's review comments (see the file's head). */
export const ReviewCard = memo(function ReviewCard({ row }: { readonly row: RowOf<"custom"> }) {
	const comments = commentsOf(row.details);
	return (
		<Message.Root
			align="end"
			aria-label={messages.you}
			aria-roledescription={messages.message}
			data-transcript-review={comments.length}
		>
			<Message.Bubble className={`${rows.bubble} ${styles.sent}`}>
				<Text className={styles.note}>{messages.sentComments(comments.length)}</Text>
				<ul className={styles.sentList}>
					{comments.map((comment, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a sent review never changes.
						<li className={styles.sentItem} key={index}>
							<Text className={styles.where}>
								{`${comment.path} · ${messages.lines(comment.line, comment.endLine)}`}
							</Text>
							{comment.quote.length > 0 ? <pre className={styles.quote}>{dedented(comment.quote)}</pre> : null}
							<div className={styles.commentBody}>
								<AnswerMarkdown text={comment.body} />
							</div>
						</li>
					))}
				</ul>
			</Message.Bubble>
		</Message.Root>
	);
});

defineMessageCard(REVIEW_TYPE, ReviewCard);
