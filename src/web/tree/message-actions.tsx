// What the tree gives a message the person sent, in the transcript: "Edit and resend", which goes back to just before
// the message with its text in the composer (a move in the tree, so it asks pi's question when it leaves answers
// behind), and "Fork from here", which starts a new session there. What either asks or says stands under the message.

import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { useState } from "react";
import { defineMessageActions, type MessageAction, useConversationPlace } from "../conversation/index.ts";
import { errorText } from "../notices/notices.ts";
import { forkBefore } from "./acts.ts";
import { holdOf } from "./hold.ts";
import { LeaveAside } from "./leave-aside.tsx";
import styles from "./message-actions.module.css";
import { messages } from "./messages.ts";
import { useLeaving } from "./use-leaving.ts";

defineMessageActions(function useTreeActions(row) {
	const { session, conversation } = useConversationPlace();
	// The text goes in front of what is written: the person asked to edit this message.
	const steps = useLeaving(session, "insert");
	const [forking, setForking] = useState(false);
	if (conversation !== "main") return undefined;
	const id = row.entryId;
	const busy = forking || steps.asides.some((aside) => aside.kind === "moving");
	const edit = () => {
		const entry = holdOf(session)
			?.state()
			.entries.find((each) => each.id === id);
		if (entry !== undefined) steps.select(entry);
	};
	const fork = () => {
		const hold = holdOf(session);
		if (hold === undefined) return;
		setForking(true);
		forkBefore(hold, id)
			.then(
				(forked) => (forked ? undefined : steps.say(id, messages.forkRefused)),
				(error: unknown) => steps.say(id, errorText(error), true),
			)
			.finally(() => setForking(false));
	};
	const actions: MessageAction[] = [
		{ key: "edit", label: messages.editAndResend, icon: <EditIcon />, disabled: busy, onPress: edit },
	];
	// pi forks before a message that has text.
	if (row.text !== "" || row.skill !== undefined) {
		actions.push({
			key: "fork",
			label: messages.forkFromHere,
			icon: <CallSplitIcon />,
			disabled: busy,
			onPress: fork,
		});
	}
	const { asides } = steps;
	return {
		actions,
		below:
			asides.length === 0 ? null : (
				<div className={styles.below} data-message-aside="">
					{asides.map((aside) => (
						<LeaveAside aside={aside} key={aside.kind} steps={steps} />
					))}
				</div>
			),
	};
});
