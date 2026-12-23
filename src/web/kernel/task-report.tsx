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
import { messages, type TaskEnd } from "./messages.ts";
import styles from "./task-report.module.css";

/** The tasks a report is about, as codemode's message carries them. */
interface Reported {
	name: string;
	status: TaskEnd;
	durationMs: number;
}

function reportedTasks(details: unknown): Reported[] {
	const tasks = (details as { tasks?: Reported[] } | undefined)?.tasks;
	return Array.isArray(tasks) ? tasks : [];
}

/** What the marker says of `tasks`; without any, the message is the note about the tree. */
function words(tasks: Reported[]): string {
	if (tasks.length === 0) return messages.keptState;
	if (tasks.length > 1) return messages.endedSeveral(tasks.length);
	return messages.ended(tasks[0].name, tasks[0].status, tasks[0].durationMs / 1000);
}

const TaskReport = memo(function TaskReport({ row }: { readonly row: RowOf<"custom"> }) {
	const { session } = useConversationPlace();
	const tasks = reportedTasks(row.details);
	const said = words(tasks);
	return (
		<Collapsible.Root data-kernel-report="">
			<Marker.Root className={rows.marker}>
				<Marker.Label
					render={<Collapsible.Trigger aria-label={messages.endedLabel(said)} className={rows.markerPress} />}
				>
					<CodeIcon />
					{said}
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

defineMessageCard("codemode-task", TaskReport);
