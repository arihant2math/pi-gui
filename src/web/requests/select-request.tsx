// A choice of one among options: each option is a button, and one press answers.

import { Button } from "@earendil-works/elanor-react";
import { AnswerForm } from "./answer-form.tsx";
import type { KindProps } from "./answering.ts";
import styles from "./select-request.module.css";

/** The options of a `select` request, and Decline. */
export function SelectRequest({ request, ...answering }: KindProps<"select">) {
	const { sending, onAnswer } = answering;
	return (
		<AnswerForm {...answering}>
			<ul className={styles.options}>
				{request.options.map((option, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: two options may read the same, and the list never reorders.
					<li key={index}>
						<Button
							className={styles.option}
							disabled={sending !== undefined}
							hierarchy="tertiary"
							onClick={() => onAnswer({ kind: "value", value: option })}
							pending={sending?.kind === "value" && sending.value === option}
						>
							{option}
						</Button>
					</li>
				))}
			</ul>
		</AnswerForm>
	);
}
