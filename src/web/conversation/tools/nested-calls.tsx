// The calls a codemode script made, in its step: one line each with the call's words from its tool's card, how it
// ended and how long it ran. pi keeps a script's calls' arguments and how they ended, never their results.

import { memo } from "react";
import type { Call } from "../model/rows.ts";
import timeline from "../steps/timeline.module.css";
import { isGoing } from "./call-text.ts";
import { CallEnd, CallIcon, CallWords } from "./call-words.tsx";
import { type CallPlace, registeredCard } from "./card.ts";
import styles from "./nested-calls.module.css";
import { callLabel } from "./words.ts";

/** `calls` as a list, in the order they were made. */
export function NestedCalls({ calls, place }: { readonly calls: readonly Call[]; readonly place: CallPlace }) {
	return (
		<ul className={styles.calls}>
			{calls.map((call) => (
				<NestedCall key={call.id} call={call} place={place} />
			))}
		</ul>
	);
}

const NestedCall = memo(function NestedCall({ call, place }: { readonly call: Call; readonly place: CallPlace }) {
	const label = callLabel(call, place);
	const Action = registeredCard(call.name)?.action;
	const going = isGoing(call);
	return (
		<li className={styles.call} data-status={going ? "running" : call.status}>
			<span className={going ? `${styles.icon} ${timeline.breathing}` : styles.icon} aria-hidden="true">
				<CallIcon kind={label.kind} />
			</span>
			<span className={styles.words}>
				<CallWords label={label} />
			</span>
			<span className={styles.end}>
				<CallEnd call={call} />
			</span>
			{Action === undefined ? null : <Action call={call} place={place} />}
		</li>
	);
});
