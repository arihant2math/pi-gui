// What stands under an entry while selecting it is under way (`use-leaving.ts`): pi's question on leaving a branch,
// in place (no summary, summarize, or summarize with instructions of the person's own), the summary being written
// with its Cancel, and a quiet line for how the move ended.

import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { Button, Marker, TextArea } from "@earendil-works/elanor-react";
import { type KeyboardEvent, useState } from "react";
import { isImeKey } from "../commands/key-events.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import type { Leaving } from "./acts.ts";
import styles from "./leave-aside.module.css";
import { messages } from "./messages.ts";
import type { Aside, LeavingSteps } from "./use-leaving.ts";

/** `aside`, drawn under its entry; `onClose` is told when the question was answered or left, to move the focus on. */
export function LeaveAside({
	aside,
	steps,
	onClose,
}: {
	readonly aside: Aside;
	readonly steps: LeavingSteps;
	readonly onClose?: () => void;
}) {
	switch (aside.kind) {
		case "question":
			return (
				<LeaveQuestion
					onAnswer={(leaving) => {
						steps.answer(leaving);
						onClose?.();
					}}
					onCancel={() => {
						steps.dismiss();
						onClose?.();
					}}
				/>
			);
		case "moving":
			// A move without a summary is over at once: nothing to say.
			if (!aside.summarizing) return null;
			return (
				<Marker.Root active className={styles.summarizing} data-tree-summarizing="" placement="start">
					<Marker.Label>
						<CallSplitIcon />
						{messages.summarizing}
					</Marker.Label>
					<Marker.Action aria-label={messages.cancelSummary} onClick={steps.stopSummary}>
						{messages.cancel}
					</Marker.Action>
				</Marker.Root>
			);
		case "note":
			return aside.failed ? (
				<ErrorLine text={aside.text} />
			) : (
				<output className={styles.note} data-tree-note="">
					{aside.text}
				</output>
			);
	}
}

/** pi's question on leaving a branch. Escape leaves the instructions, then the question. */
function LeaveQuestion({
	onAnswer,
	onCancel,
}: {
	readonly onAnswer: (leaving: Leaving) => void;
	readonly onCancel: () => void;
}) {
	const [writing, setWriting] = useState(false);
	const [instructions, setInstructions] = useState("");
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || isImeKey(event.nativeEvent)) return;
		event.preventDefault();
		if (writing) setWriting(false);
		else onCancel();
	};
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset draws a frame of its own; this is a question with its answers.
		<div
			aria-label={messages.leaveQuestion}
			className={styles.question}
			data-tree-question=""
			onKeyDown={onKeyDown}
			role="group"
		>
			<p className={styles.words}>{messages.leaveQuestion}</p>
			{writing ? (
				<>
					<TextArea
						aria-label={messages.instructions}
						autoFocus
						className={styles.instructions}
						onKeyDown={(event) => {
							if (event.key !== "Enter" || event.shiftKey || isImeKey(event.nativeEvent)) return;
							event.preventDefault();
							onAnswer({ summarize: true, instructions });
						}}
						onValueChange={setInstructions}
						placeholder={messages.instructionsPlaceholder}
						rows={2}
						value={instructions}
					/>
					<div className={styles.answers}>
						<Button
							density="compact"
							hierarchy="secondary"
							onClick={() => onAnswer({ summarize: true, instructions })}
						>
							{messages.summarize}
						</Button>
						<Button density="compact" hierarchy="tertiary" onClick={() => setWriting(false)}>
							{messages.back}
						</Button>
					</div>
				</>
			) : (
				<div className={styles.answers}>
					<Button
						autoFocus
						data-tree-answer="none"
						density="compact"
						hierarchy="secondary"
						onClick={() => onAnswer({ summarize: false })}
					>
						{messages.noSummary}
					</Button>
					<Button
						data-tree-answer="summarize"
						density="compact"
						hierarchy="secondary"
						onClick={() => onAnswer({ summarize: true })}
					>
						{messages.summarize}
					</Button>
					<Button
						data-tree-answer="instructions"
						density="compact"
						hierarchy="tertiary"
						onClick={() => setWriting(true)}
					>
						{messages.withInstructions}
					</Button>
					<Button data-tree-answer="cancel" density="compact" hierarchy="tertiary" onClick={onCancel}>
						{messages.cancel}
					</Button>
				</div>
			)}
		</div>
	);
}
