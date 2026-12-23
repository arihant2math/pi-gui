// The question whether to trust a project folder, as the request sheet draws it: the folder's path, what trusting it
// means, and pi's five answers in words. The host marks the request (`trust`) and gives the answers as ids.

import { Button } from "@earendil-works/elanor-react";
import type { TrustAnswer, TrustQuestion } from "../../protocol/session.ts";
import { AnswerForm } from "../requests/answer-form.tsx";
import type { Answering } from "../requests/answering.ts";
import select from "../requests/select-request.module.css";
import { shortPath, useInfo } from "../stores/info.ts";
import { messages } from "./messages.ts";
import styles from "./trust-request.module.css";

/** What each of pi's answers reads as; `parent` is the folder above, as people write it. */
function words(answer: string, parent: string): string {
	switch (answer as TrustAnswer) {
		case "trust":
			return messages.trust;
		case "trustParent":
			return messages.trustParent(parent);
		case "trustOnce":
			return messages.trustOnce;
		case "distrust":
			return messages.distrust;
		case "distrustOnce":
			return messages.distrustOnce;
	}
}

/** The trust question's part of a request's card: the folder, the sentence, the answers, and Cancel. */
export function TrustRequest({
	trust,
	options,
	...answering
}: Answering & { trust: TrustQuestion; options: readonly string[] }) {
	const home = useInfo()?.home;
	const { sending, onAnswer } = answering;
	const parent = trust.parent === undefined ? "" : shortPath(trust.parent, home);
	return (
		<AnswerForm {...answering}>
			<div className={styles.words}>
				<p className={styles.folder} data-trust-folder="">
					{shortPath(trust.folder, home)}
				</p>
				<p className={styles.meaning}>{messages.meaning}</p>
			</div>
			<ul className={styles.answers}>
				{options.map((option) => (
					<li key={option}>
						<Button
							className={select.option}
							data-trust-answer={option}
							disabled={sending !== undefined}
							hierarchy="tertiary"
							onClick={() => onAnswer({ kind: "value", value: option })}
							pending={sending?.kind === "value" && sending.value === option}
						>
							{words(option, parent)}
						</Button>
					</li>
				))}
			</ul>
		</AnswerForm>
	);
}
