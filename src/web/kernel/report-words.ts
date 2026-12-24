// What the message codemode sends the agent when tasks end says in one line: which task and how it ended. The
// transcript's marker and the tree's row both say it so. Pure.

import { messages, type TaskEnd } from "./messages.ts";

/** The type of the message, as codemode sends it. */
export const REPORT_TYPE = "codemode-task";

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

/**
 * What the message with `details` says of its tasks, and of a single one how it ended, which the marker keeps whole
 * where the task's name is cut short; without any, the message is the note about the tree.
 */
export function reportWords(details: unknown): [what: string, how?: string] {
	const tasks = reportedTasks(details);
	if (tasks.length === 0) return [messages.keptState];
	if (tasks.length > 1) return [messages.endedSeveral(tasks.length)];
	const [{ name, status, durationMs }] = tasks;
	return [messages.endedTask(name), messages.endedHow(status, durationMs / 1000)];
}
