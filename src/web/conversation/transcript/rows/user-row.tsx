// A message to the agent, on Elanor's `Message`: the person's own, in a bubble at the end side. From Pi Roam's
// plugins/transcript/rows/user-row.tsx, without senders and mentions: every message here is the person's.

import { IconButton, Message } from "@earendil-works/elanor-react";
import type { ImageContent } from "@earendil-works/pi-ai";
import { memo, type ReactNode } from "react";
import { useConversationPlace } from "../../conversation-place.ts";
import type { RowOf } from "../../model/rows.ts";
import { messageTime } from "../message-time.ts";
import { messages } from "../messages.ts";
import { Pictures } from "../pictures.tsx";
import styles from "./rows.module.css";

/** Something the person may do with a message (a queued one's Edit and Cancel). */
export interface MessageAction {
	readonly key: string;
	readonly label: string;
	readonly icon: ReactNode;
	/** While an action of the message runs: none presses again. */
	readonly disabled: boolean;
	readonly onPress: () => void;
}

/** A message the person sent. */
export const UserRow = memo(function UserRow({ row }: { readonly row: RowOf<"user"> }) {
	return <UserMessage text={row.text} images={row.images} skill={row.skill} sentAt={row.at} />;
});

/**
 * A message bubble at the end side: its pictures, the skill it calls, its text, its time (`sentAt`; none for a queued
 * one, which is faded) or in its place a `note` (a queued one's "Queued (steer)"), and under it its `actions`, small
 * dimmed icons as under an answer.
 */
export function UserMessage(props: {
	readonly text: string;
	readonly images?: readonly ImageContent[];
	readonly skill?: string | undefined;
	readonly sentAt?: number;
	readonly pending?: boolean;
	readonly note?: string;
	readonly actions?: readonly MessageAction[];
}) {
	const { session } = useConversationPlace();
	const { actions, images, skill } = props;
	const sent = props.sentAt === undefined ? undefined : messageTime(props.sentAt);
	return (
		<Message.Root
			align="end"
			aria-label={messages.you}
			aria-roledescription={messages.message}
			time={sent?.label}
			pending={props.pending}
			data-transcript-user=""
		>
			<Message.Bubble className={styles.bubble}>
				{images === undefined ? null : <Pictures images={images} session={session} />}
				{skill === undefined ? null : <span className={styles.skill}>{messages.skill(skill)}</span>}
				{props.text === "" ? null : (
					<Message.Text
						className={styles.saidText}
						showLessLabel={messages.showLess}
						showMoreLabel={messages.showMore}
					>
						<p className={styles.said} dir="auto">
							{props.text}
						</p>
					</Message.Text>
				)}
				{sent === undefined ? null : (
					<Message.Info>
						<Message.Time className={styles.saidTime} dateTime={sent.dateTime} />
					</Message.Info>
				)}
				{/* A queued one's note where a sent one's time goes: in the bubble's lower end corner. */}
				{props.note === undefined ? null : (
					<Message.Info>
						<span className={styles.saidNote}>{props.note}</span>
					</Message.Info>
				)}
			</Message.Bubble>
			{actions === undefined ? null : (
				<Message.Footer className={styles.actionsFooter}>
					<Message.Actions className={styles.messageActions}>
						{actions.map((action) => (
							<IconButton
								aria-label={action.label}
								disabled={action.disabled}
								key={action.key}
								onClick={action.onPress}
							>
								{action.icon}
							</IconButton>
						))}
					</Message.Actions>
				</Message.Footer>
			)}
		</Message.Root>
	);
}
