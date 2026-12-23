// What a turn's finished calls left for the reader, under the turn's answer (Pi Roam's results, plugins/transcript/
// rows/results-row.tsx): each tool card's `result` once, given the calls of every card that shares it, a script's own
// calls among them. The transcript knows no tool by name: a card says what its calls left.

import type { ComponentType } from "react";
import { useConversationPlace } from "../../conversation-place.ts";
import type { Call } from "../../model/rows.ts";
import type { ToolCardResults } from "../../tools/card.ts";
import { cardOf } from "../../tools/cards.ts";
import styles from "./rows.module.css";

/** The results of `calls`, a turn's; nothing where no card has one. */
export function TurnResults({ calls }: { readonly calls: readonly Call[] }) {
	const { session, cwd } = useConversationPlace();
	const left = new Map<ComponentType<ToolCardResults>, Call[]>();
	const gather = (call: Call) => {
		const { result } = cardOf(call.name);
		if (result !== undefined && call.status === "done") left.set(result, [...(left.get(result) ?? []), call]);
		call.nested.forEach(gather);
	};
	calls.forEach(gather);
	if (left.size === 0) return null;
	return (
		<div className={styles.results} data-transcript-results="">
			{[...left].map(([Result, made]) => (
				<Result key={made[0]!.id} calls={made} place={{ session, cwd }} />
			))}
		</div>
	);
}
