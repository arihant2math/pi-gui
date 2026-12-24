// A message to the agent, on Elanor's `Message`: the person's own, in a bubble at the end side. From Pi Roam's
// plugins/transcript/rows/user-row.tsx, without senders and mentions: every message here is the person's.

import { IconButton, Message } from "@earendil-works/elanor-react";
import type { ImageContent } from "@earendil-works/pi-ai";
import { memo, type ReactNode } from "react";
import { ContextMenu } from "../../../kit/overlays.ts";
import { useTouch } from "../../composer/touch.ts";
import { useConversationPlace } from "../../conversation-place.ts";
import type { RowOf } from "../../model/rows.ts";
import { useMessageActions } from "../message-actions.ts";
import { messageTime } from "../message-time.ts";
import { messages } from "../messages.ts";
import { Pictures } from "../pictures.tsx";
import { ActionTip } from "./answer-row.tsx";
import styles from "./rows.module.css";

/** Something the person may do with a message (a queued one's Edit and Cancel, a sent one's Fork from here). */
export interface MessageAction {
	readonly key: string;
	readonly label: string;
	readonly icon: ReactNode;
	/** While an action of the message runs: none presses again. */
	readonly disabled: boolean;
	readonly onPress: () => void;
}

/** A message the person sent; its actions show while the pointer or the focus is on it, and in its menu. */
export const UserRow = memo(function UserRow({ row }: { readonly row: RowOf<"user"> }) {
	const extra = useMessageActions(row);
	return (
		<UserMessage
			text={row.text}
			images={row.images}
			skill={row.skill}
			sentAt={row.at}
			actions={extra?.actions}
			quiet
			below={extra?.below}
		/>
	);
});

/**
 * A message bubble at the end side: its pictures, the skill it calls, its text, its time (`sentAt`; none for a queued
 * one, which is faded) or in its place a `note` (a queued one's "Queued (steer)"), and under it its `actions`, small
 * dimmed icons as under an answer; `quiet` ones are its bubble's menu too, and where a pointer can rest stand beside
 * the bubble, shown only while the pointer or the focus is on the message.
 */
export function UserMessage(props: {
	readonly text: string;
	readonly images?: readonly ImageContent[];
	readonly skill?: string | undefined;
	readonly sentAt?: number;
	readonly pending?: boolean;
	readonly note?: string;
	readonly actions?: readonly MessageAction[] | undefined;
	readonly quiet?: boolean;
	readonly below?: ReactNode;
}) {
	const { session } = useConversationPlace();
	const { images, skill } = props;
	const actions = props.actions === undefined || props.actions.length === 0 ? undefined : props.actions;
	const menu = props.quiet === true ? actions : undefined;
	const sent = props.sentAt === undefined ? undefined : messageTime(props.sentAt);
	// Where a pointer can rest, a sent message's actions stand beside its bubble and show with the pointer.
	const beside = !useTouch() && props.quiet === true;
	const buttons = actions?.map((action) => (
		<ActionTip key={action.key} label={action.label}>
			<IconButton
				aria-label={action.label}
				data-message-action={action.key}
				disabled={action.disabled}
				onClick={action.onPress}
			>
				{action.icon}
			</IconButton>
		</ActionTip>
	));
	const bubble = (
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
				<Message.Info className={styles.saidInfo}>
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
	);
	const message = (
		<Message.Root
			align="end"
			aria-label={messages.you}
			aria-roledescription={messages.message}
			time={sent?.label}
			pending={props.pending}
			data-transcript-user=""
		>
			{menu === undefined ? (
				bubble
			) : (
				<ContextMenu.Root>
					<ContextMenu.Trigger render={bubble} />
					<ContextMenu.Portal>
						<ContextMenu.Positioner>
							<ContextMenu.Popup>
								{menu.map((action) => (
									<ContextMenu.Item
										disabled={action.disabled}
										icon={action.icon}
										key={action.key}
										onClick={action.onPress}
									>
										{action.label}
									</ContextMenu.Item>
								))}
							</ContextMenu.Popup>
						</ContextMenu.Positioner>
					</ContextMenu.Portal>
				</ContextMenu.Root>
			)}
			{actions === undefined ? null : beside ? (
				<Message.Actions className={styles.messageActions} data-quiet="" data-transcript-message-actions="">
					{buttons}
				</Message.Actions>
			) : (
				<Message.Footer className={styles.actionsFooter}>
					<Message.Actions className={styles.messageActions} data-transcript-message-actions="">
						{buttons}
					</Message.Actions>
				</Message.Footer>
			)}
		</Message.Root>
	);
	return props.below === undefined || props.below === null ? (
		message
	) : (
		<>
			{message}
			{props.below}
		</>
	);
}
