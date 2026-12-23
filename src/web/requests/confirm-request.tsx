// A confirmation: the card's question is answered Yes or No. The agent reads a declined one as No, so the card has no
// Decline beside No; Escape still declines.

import { Button } from "@earendil-works/elanor-react";
import { AnswerForm } from "./answer-form.tsx";
import type { Answering } from "./answering.ts";
import { messages } from "./messages.ts";

/** The buttons of a `confirm` request: No, Yes. */
export function ConfirmRequest(answering: Answering) {
	const { sending, onAnswer } = answering;
	const sent = sending?.kind === "value" ? sending.value : undefined;
	return (
		<AnswerForm
			{...answering}
			decline={false}
			actions={
				<>
					<Button
						disabled={sending !== undefined}
						hierarchy="secondary"
						onClick={() => onAnswer({ kind: "value", value: false })}
						pending={sent === false}
					>
						{messages.no}
					</Button>
					<Button
						disabled={sending !== undefined}
						onClick={() => onAnswer({ kind: "value", value: true })}
						pending={sent === true}
					>
						{messages.yes}
					</Button>
				</>
			}
		/>
	);
}
