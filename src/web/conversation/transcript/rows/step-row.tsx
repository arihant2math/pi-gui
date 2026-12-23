// A call as a row of its own (detail 4): its words and state on a Ticker of one item; a press shows it in the Steps
// pane. From Pi Roam's plugins/transcript/rows/step-row.tsx.

import { ChevronRightIcon } from "@earendil-works/elanor-icons-react/chevron-right";
import { Ticker } from "@earendil-works/elanor-react";
import { memo } from "react";
import { usePanes } from "../../../panes/panes.ts";
import { useConversationPlace } from "../../conversation-place.ts";
import type { RowOf } from "../../model/rows.ts";
import { stepsTarget, useRunShown } from "../../steps/shown.ts";
import styles from "./rows.module.css";
import { CallLineWords } from "./run-row.tsx";

/** A call's line. */
export const StepRow = memo(function StepRow({ row }: { readonly row: RowOf<"step"> }) {
	const { session, conversation, cwd } = useConversationPlace();
	const panes = usePanes();
	const { call } = row;
	const running = call.status === "running" || call.status === "writing";
	const open = useRunShown(session, conversation, call.id);
	return (
		<Ticker.Root active={running} live={false}>
			<Ticker.Line
				className={styles.line}
				render={(line) => (
					<button
						{...line}
						type="button"
						aria-expanded={open}
						onClick={() => panes.open("steps", stepsTarget(conversation, call.id))}
					/>
				)}
			>
				<Ticker.Viewport>
					<Ticker.Item value={call.id} semantic={call.status === "failed" ? "negative" : "neutral"}>
						<CallLineWords call={call} session={session} cwd={cwd} />
					</Ticker.Item>
				</Ticker.Viewport>
				<Ticker.End aria-hidden>
					<ChevronRightIcon />
				</Ticker.End>
			</Ticker.Line>
		</Ticker.Root>
	);
});
