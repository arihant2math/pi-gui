// A finished background task in the transcript: the message codemode sends the agent when tasks end, as a marker
// that says which task and how it ended ("Background task build finished"); pressed, it opens the report the agent
// got below it (the task's value or error and what it printed), with any pictures. Tasks that end together share one
// message, and one marker. The note codemode sends after a move in the session's tree reads the same way.

import { CodeIcon } from "@earendil-works/elanor-icons-react/code";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { Collapsible, Marker } from "@earendil-works/elanor-react";
import { memo } from "react";
import { CodeBlock, defineMessageCard, type RowOf, useConversationPlace } from "../conversation/index.ts";
import { Pictures } from "../conversation/transcript/pictures.tsx";
import rows from "../conversation/transcript/rows/rows.module.css";
import { messages } from "./messages.ts";
import { REPORT_TYPE, reportWords } from "./report-words.ts";
import styles from "./task-report.module.css";

const TaskReport = memo(function TaskReport({ row }: { readonly row: RowOf<"custom"> }) {
	const { session } = useConversationPlace();
	const said = reportWords(row.details);
	const [what, how] = said;
	return (
		<Collapsible.Root data-kernel-report="">
			<Marker.Root className={rows.marker}>
				<Marker.Label
					render={
						<Collapsible.Trigger
							aria-label={messages.endedLabel(said.join(" "))}
							className={`${rows.markerPress} ${styles.press}`}
						/>
					}
				>
					<CodeIcon />
					<span className={styles.what}>{what}</span>
					{how !== undefined && <span className={styles.how}>{` ${how}`}</span>}
					<ExpandMoreIcon className={`${rows.markerChevron} ${rows.fold}`} />
				</Marker.Label>
			</Marker.Root>
			<Collapsible.Panel>
				<div className={styles.report}>
					<CodeBlock code={row.text} keep="end" label={messages.report} />
					<Pictures images={row.images} session={session} />
				</div>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
});

defineMessageCard(REPORT_TYPE, TaskReport);
