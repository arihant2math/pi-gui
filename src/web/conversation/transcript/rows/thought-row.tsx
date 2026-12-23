// An answer's thinking as a row of its own (detail 3 and 4): a line like a run's, "Thought", closed at 3, open at 4.
// From Pi Roam's plugins/transcript/rows/thought-row.tsx.

import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { Collapsible, Text, Ticker } from "@earendil-works/elanor-react";
import { memo } from "react";
import type { RowOf } from "../../model/rows.ts";
import { ThoughtIcon } from "../../tools/call-words.tsx";
import { messages } from "../messages.ts";
import styles from "./rows.module.css";

/** A thought: its line, and the whole of it while open. */
export const ThoughtRow = memo(function ThoughtRow({ row }: { readonly row: RowOf<"thought"> }) {
	const { thought } = row;
	return (
		<Collapsible.Root defaultOpen={row.open} className={styles.thoughtRow}>
			<Ticker.Root active={thought.writing} live={false}>
				<Ticker.Line className={styles.line} render={(line) => <Collapsible.Trigger {...line} />}>
					<Ticker.Viewport>
						<Ticker.Item value="thought">
							<ThoughtIcon />
							{thought.writing ? messages.thinking : messages.thought}
						</Ticker.Item>
					</Ticker.Viewport>
					<Ticker.End aria-hidden>
						<ExpandMoreIcon className={styles.fold} />
					</Ticker.End>
				</Ticker.Line>
			</Ticker.Root>
			<Collapsible.Panel>
				<Text className={styles.thinking}>{thought.text.trim()}</Text>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
});
