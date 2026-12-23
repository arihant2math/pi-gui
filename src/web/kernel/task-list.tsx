// The kernel's background tasks, in the Kernel pane above its terminal: one line each with the task's name, what it
// is doing (its last tool call or that tool's last line), how long ago it started, and Cancel. Cancelling aborts the
// task's signal; the agent is told who cancelled it. Nothing while no task runs.

import { Button } from "@earendil-works/elanor-react";
import { memo, useState } from "react";
import type { KernelTask } from "../../protocol/session.ts";
import { TimeAgo } from "../kit/time-ago.ts";
import { errorText, notify } from "../notices/notices.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import styles from "./task-list.module.css";

/** The tasks of `session`'s kernel, oldest first. */
export function TaskList({ session, tasks }: { session: string; tasks: readonly KernelTask[] }) {
	if (tasks.length === 0) return null;
	return (
		<ul aria-label={messages.tasks} className={styles.tasks} data-kernel-tasks="">
			{tasks.map((task) => (
				<Task key={task.name} session={session} task={task} />
			))}
		</ul>
	);
}

const Task = memo(function Task({ session, task }: { session: string; task: KernelTask }) {
	const server = useServer();
	// Until the task is gone from the list, or the cancel was refused.
	const [cancelling, setCancelling] = useState(false);
	const cancel = () => {
		setCancelling(true);
		server.call("session.cancelTask", { session, name: task.name }).catch((error: unknown) => {
			setCancelling(false);
			notify("error", messages.couldntCancel(errorText(error)));
		});
	};
	return (
		<li className={styles.task} data-kernel-task={task.name}>
			<bdi className={styles.name}>{task.name}</bdi>
			<span className={styles.activity} title={task.activity}>
				{task.activity}
			</span>
			<TimeAgo at={task.startedAt} className={styles.time} />
			<Button
				aria-label={messages.cancelTask(task.name)}
				className={styles.cancel}
				density="compact"
				hierarchy="tertiary"
				onClick={cancel}
				pending={cancelling}
			>
				{messages.cancel}
			</Button>
		</li>
	);
});
