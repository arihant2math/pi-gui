// The live tail's rows besides the run's line: a queued message with its Edit and Cancel, a failure, a retry's wait.
// After Pi Roam's plugins/transcript/rows/live-rows.tsx.

import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { SyncIcon } from "@earendil-works/elanor-icons-react/sync";
import { Notice } from "@earendil-works/elanor-react";
import { memo, useLayoutEffect, useState } from "react";
import { ErrorLine } from "../../../kit/error-line.tsx";
import { offerText, signInOffer } from "../../../settings/providers/auth-errors.ts";
import { useSignInLink } from "../../../settings/providers/wanted.ts";
import { useModels } from "../../../stores/models.ts";
import { useServer } from "../../../transport/server.ts";
import { useConversationPlace } from "../../conversation-place.ts";
import type { RowOf } from "../../model/rows.ts";
import { messages } from "../messages.ts";
import styles from "./rows.module.css";
import { type MessageAction, UserMessage } from "./user-row.tsx";

const NOTE = {
	steer: messages.queuedSteer,
	followUp: messages.queuedFollowUp,
} as const;

/** A queued message: faded, its note where the time goes, Edit (back into the draft) and Cancel under it. */
export const QueuedRow = memo(function QueuedRow({ row }: { readonly row: RowOf<"queued"> }) {
	const server = useServer();
	const place = useConversationPlace();
	const [taking, setTaking] = useState(false);
	const [refusal, setRefusal] = useState<string>();
	const take = async (edit: boolean) => {
		setTaking(true);
		try {
			const { text } = await server.call("session.removeQueued", {
				session: place.session,
				conversation: place.conversation,
				kind: row.mode === "steer" ? "steering" : "followUp",
				index: row.index,
				text: row.text,
			});
			if (edit) place.composer.current?.insert(text);
		} catch (error) {
			setRefusal((edit ? messages.couldntEditQueued : messages.couldntCancelQueued)(errorText(error)));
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

/** pi's own lead of a compaction's failure, which the row's title says already. */
const OWN_WORDS = /^(?:Compaction|Auto-compaction) failed: /;

/** A failure in the conversation: what failed, and under it what the provider or pi said. */
export const FailedRow = memo(function FailedRow({ row }: { readonly row: RowOf<"failed"> }) {
	// An answer that failed for want of a sign-in offers one: it leads to the Providers section.
	const offer = row.reason === "error" && row.message !== undefined ? signInOffer(row.message) : undefined;
	const signIn = useSignInLink();
	const offered = useModels();
	const provider =
		offer?.provider === undefined || offered.kind !== "ready"
			? offer?.provider
			: (offered.providerNames.get(offer.provider) ?? offer.provider);
	const words = offer === undefined ? undefined : offerText(offer, provider);
	return (
		<Notice.Root className={styles.failure} defaultOpen live={false} semantic="negative">
			<Notice.Icon />
			{row.message === undefined ? (
				<Notice.Title>{FAILED[row.reason]}</Notice.Title>
			) : (
				<>
					<Notice.Trigger>{FAILED[row.reason]}</Notice.Trigger>
					{offer === undefined ? null : (
						<Notice.Actions>
							<Notice.Action onClick={() => signIn(offer.provider)}>{messages.signIn}</Notice.Action>
						</Notice.Actions>
					)}
					<Notice.Detail>
						{words ?? (row.reason === "compaction" ? row.message.replace(OWN_WORDS, "") : row.message)}
					</Notice.Detail>
				</>
			)}
		</Notice.Root>
	);
});

/** A failed answer's wait before pi tries again: the countdown, and why the answer failed. */
export const RetryRow = memo(function RetryRow({ row }: { readonly row: RowOf<"retry"> }) {
	const { retry } = row;
	const [left, setLeft] = useState(() => secondsLeft(retry.until));
	// Before the paint, so a new try never shows the last wait's number.
	useLayoutEffect(() => {
		setLeft(secondsLeft(retry.until));
		const timer = setInterval(() => setLeft(secondsLeft(retry.until)), 1000);
		return () => clearInterval(timer);
	}, [retry.until]);
	return (
		<Notice.Root className={styles.failure} semantic="warning" active={left <= 0}>
			<Notice.Icon>
				<SyncIcon />
			</Notice.Icon>
			<Notice.Trigger>{row.of === "answer" ? messages.answerFailed : messages.summaryFailed}</Notice.Trigger>
			<Notice.Count>{messages.tryingAgain(left, retry.attempt, retry.maxAttempts)}</Notice.Count>
			{/* Keyed: the row stays from one try to the next, and each wait's bar starts empty. */}
			<WaitBar key={retry.until} until={retry.until} />
			<Notice.Detail>{retry.error}</Notice.Detail>
		</Notice.Root>
	);
});

/** The bar of one wait, filling from when it is first shown. */
function WaitBar({ until }: { readonly until: number }) {
	const [start] = useState(() => Date.now());
	return <Notice.Progress start={start} end={until} />;
}

function secondsLeft(until: number): number {
	return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}
