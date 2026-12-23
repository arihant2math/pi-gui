// The conversation's column while there is no conversation to show: skeletons in the shape of one while it loads, a
// failure's words with Retry. After Pi Roam's plugins/transcript/transcript-view.tsx.

import { Button, Message, SkeletonText, Text } from "@earendil-works/elanor-react";
import { InColumn } from "./column.tsx";
import { messages } from "./messages.ts";
import styles from "./states.module.css";

/** A conversation on its way: a question's bubble at the end side, an answer's lines across the column. */
export function ConversationLoading() {
	return (
		<InColumn>
			<output className={styles.loading} aria-busy="true" aria-label={messages.loadingConversation}>
				<Message.Skeleton align="end" lines={1} />
				<SkeletonText lines={4} />
				<Message.Skeleton align="end" lines={2} />
				<SkeletonText lines={3} />
			</output>
		</InColumn>
	);
}

/** A conversation that couldn't be had: `text` says why, and Retry asks again when given. */
export function ConversationFailed({ text, onRetry }: { readonly text: string; readonly onRetry?: () => void }) {
	return (
		<InColumn>
			<div className={styles.failed}>
				<Text role="alert" className={styles.failedText}>
					{text}
				</Text>
				{onRetry === undefined ? null : (
					<Button hierarchy="secondary" density="compact" onClick={onRetry}>
						{messages.retry}
					</Button>
				)}
			</div>
		</InColumn>
	);
}
