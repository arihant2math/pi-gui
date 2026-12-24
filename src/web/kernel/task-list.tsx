// The kernel's background tasks, in the Kernel pane above its terminal: one line each with the task's name, what it
// is doing (its last command or its tool's last line), how long ago it started, and Cancel. Cancelling aborts the
// task's signal; the agent is told who cancelled it. A task that goes while its Cancel holds the focus hands it on.
// Nothing while no task runs.

import { Button } from "@earendil-works/elanor-react";
import { memo, useRef, useState } from "react";
import type { KernelTask } from "../../protocol/session.ts";
import { TimeAgo } from "../kit/time-ago.ts";
import { errorText, notify } from "../notices/notices.ts";
import { useServer } from "../transport/server.ts";
import { useFocusOnward } from "./focus-onward.ts";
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
	const row = useRef<HTMLLIElement>(null);
	useFocusOnward(row);
	// Until the task is gone from the list, or the cancel was refused.
	const [cancelling, setCancelling] = useState(false);
	const cancel = () => {
		setCancelling(true);
		server.call("session.cancelTask", { session, name: task.name }).catch((error: unknown) => {
			setCancelling(false);
			notify("error", messages.couldntCancel(errorText(error)));
		});
	};
	const name = messages.task(task.name);
	const doing = task.activity === undefined ? undefined : messages.doing(task.activity);
	return (
		<li className={styles.task} data-kernel-task={task.name} ref={row}>
			<bdi className={styles.name}>{name}</bdi>
			<span className={styles.activity} title={doing}>
				{doing}
			</span>
			<TimeAgo at={task.startedAt} className={styles.time} />
			<Button
				aria-label={messages.cancelTask(name)}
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
