// The live tail's rows besides the run's line: a queued message with its Edit and Cancel, a failure, a retry's wait.
// After Pi Roam's plugins/transcript/rows/live-rows.tsx.

import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { SyncIcon } from "@earendil-works/elanor-icons-react/sync";
import { Notice } from "@earendil-works/elanor-react";
import { memo, useEffect, useState } from "react";
import { ErrorLine } from "../../../kit/error-line.tsx";
import { type Server, useServer } from "../../../transport/server.ts";
import { type ConversationPlace, useConversationPlace } from "../../conversation-place.ts";
import type { RowOf } from "../../model/rows.ts";
import { messages } from "../messages.ts";
import styles from "./rows.module.css";
import { type MessageAction, UserMessage } from "./user-row.tsx";

const NOTE = {
	steer: messages.queuedSteer,
	followUp: messages.queuedFollowUp,
	held: messages.queuedHeld,
} as const;

/**
 * Takes a queued message out of pi's queue. pi takes back only the whole queue, so the others are queued again as
 * they were. Answers whether the message was still queued.
 */
async function takeQueued(server: Server, place: ConversationPlace, row: RowOf<"queued">): Promise<boolean> {
	const { session, conversation } = place;
	const queue = await server.call("session.clearQueue", { session });
	const list = row.mode === "steer" ? queue.steering : queue.followUp;
	const at = list[row.index] === row.text ? row.index : list.indexOf(row.text);
	if (at >= 0) list.splice(at, 1);
	for (const text of queue.steering)
		await server.call("session.prompt", { session, conversation, text, behavior: "steer" });
	for (const text of queue.followUp) {
		await server.call("session.prompt", { session, conversation, text, behavior: "followUp" });
	}
	return at >= 0;
}

/** A queued message: faded, its note where the time goes, Edit (back into the draft) and Cancel under it. */
export const QueuedRow = memo(function QueuedRow({ row }: { readonly row: RowOf<"queued"> }) {
	const server = useServer();
	const place = useConversationPlace();
	const [taking, setTaking] = useState(false);
	const [refusal, setRefusal] = useState<string>();
	const take = async (edit: boolean) => {
		if (row.mode === "held") {
			const held = place.takeHeld(row.index);
			if (edit && held !== undefined) place.composer.current?.insert(held.text);
			return;
		}
		setTaking(true);
		try {
			const queued = await takeQueued(server, place, row);
			if (!queued) setRefusal(messages.queuedGone);
			else if (edit) place.composer.current?.insert(row.text);
		} catch (error) {
			setRefusal(messages.didntWork(edit ? messages.editQueued : messages.cancelQueued, errorText(error)));
		} finally {
			setTaking(false);
		}
	};
	const actions: readonly MessageAction[] = [
		{ key: "edit", label: messages.editQueued, icon: <EditIcon />, disabled: taking, onPress: () => void take(true) },
		{
			key: "cancel",
			label: messages.cancelQueued,
			icon: <CloseIcon />,
			disabled: taking,
			onPress: () => void take(false),
		},
	];
	return (
		<>
			<UserMessage text={row.text} pending note={NOTE[row.mode]} actions={actions} />
			{refusal === undefined ? null : <ErrorLine text={refusal} />}
		</>
	);
});

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

const FAILED = {
	error: messages.answerFailed,
	length: messages.answerCut,
	compaction: messages.compactionFailed,
} as const;

/** A failure in the conversation: what failed, and under it what the provider or pi said. */
export const FailedRow = memo(function FailedRow({ row }: { readonly row: RowOf<"failed"> }) {
	return (
		<Notice.Root className={styles.failure} defaultOpen live={false} semantic="negative">
			<Notice.Icon />
			{row.message === undefined ? (
				<Notice.Title>{FAILED[row.reason]}</Notice.Title>
			) : (
				<>
					<Notice.Trigger>{FAILED[row.reason]}</Notice.Trigger>
					<Notice.Detail>{row.message}</Notice.Detail>
				</>
			)}
		</Notice.Root>
	);
});

/** A failed answer's wait before pi tries again: the countdown, and why the answer failed. */
export const RetryRow = memo(function RetryRow({ row }: { readonly row: RowOf<"retry"> }) {
	const { retry } = row;
	const [start] = useState(() => Date.now());
	const [left, setLeft] = useState(() => secondsLeft(retry.until));
	useEffect(() => {
		setLeft(secondsLeft(retry.until));
		const timer = setInterval(() => setLeft(secondsLeft(retry.until)), 1000);
		return () => clearInterval(timer);
	}, [retry.until]);
	return (
		<Notice.Root className={styles.failure} semantic="warning" active={left <= 0}>
			<Notice.Icon>
				<SyncIcon />
			</Notice.Icon>
			<Notice.Trigger>{messages.answerFailed}</Notice.Trigger>
			<Notice.Count>{messages.tryingAgain(left, retry.attempt, retry.maxAttempts)}</Notice.Count>
			<Notice.Progress start={start} end={retry.until} />
			<Notice.Detail>{retry.error}</Notice.Detail>
		</Notice.Root>
	);
});

function secondsLeft(until: number): number {
	return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}
