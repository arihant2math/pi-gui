// The words of the Kernel pane, and of background tasks in the composer's footer and the transcript.

const NUMBER = new Intl.NumberFormat();
const SECONDS = new Intl.NumberFormat(undefined, {
	style: "unit",
	unit: "second",
	unitDisplay: "narrow",
	maximumFractionDigits: 1,
});

/** How a background task ended, as its report says it. */
export type TaskEnd = "ok" | "error" | "cancelled" | "killed";

/** The number of the script a task is, where the task is one that went on past its time: its name is its cell's id. */
function scriptOf(name: string): string | undefined {
	return /^cell(\d+)$/.exec(name)?.[1];
}

/** Every string of this area, by key. */
export const messages = {
	title: "Kernel",
	/** The command that shows the pane. */
	open: "Open kernel",
	/** The terminal, named for screen readers. */
	terminal: "Kernel terminal",
	loading: "Loading…",
	notOpen: "This session isn't open.",
	empty: "No scripts have run in this session",
	/** What the kernel showed so far couldn't be read, then why. */
	couldntShow: (why: string) => `Couldn't load the kernel's terminal. ${why}`,
	retry: "Retry",
	tasks: "Background tasks",
	cancel: "Cancel",
	/** A task by the name the agent gave it; a script that went on past its time by its number. */
	task: (name: string) => {
		const script = scriptOf(name);
		return script === undefined ? name : `Script ${script}`;
	},
	/** What a task is doing, without the name of the tool it called: the command, or the tool's last line. */
	doing: (activity: string) => {
		const rest = activity.replace(/^\S+ (?=\S)/, "");
		return /^[{[]/.test(rest) ? "" : rest;
	},
	cancelTask: (name: string) => `Cancel ${name}`,
	couldntCancel: (why: string) => `Couldn't cancel the task. ${why}`,
	reset: "Reset kernel…",
	resetTitle: "Reset the kernel?",
	resetText: "Everything its scripts kept is lost, and its background tasks stop. The next script starts a new one.",
	resetAct: "Reset",
	/** The composer's footer while tasks run; its short form in a narrow composer. */
	running: (count: number) => (count === 1 ? "1 background task" : `${NUMBER.format(count)} background tasks`),
	runningShort: (count: number) => (count === 1 ? "1 task" : `${NUMBER.format(count)} tasks`),
	/** A finished task in the transcript, by its name. */
	endedTask: (name: string) => {
		const script = scriptOf(name);
		return script === undefined ? `Background task ${name}` : `Background script ${script}`;
	},
	/** How it ended, after its name, with how long it ran. */
	endedHow: (how: TaskEnd, seconds: number) => {
		const words = { ok: "finished", error: "failed", cancelled: "was canceled", killed: "was lost" }[how];
		return `${words} · ${SECONDS.format(seconds)}`;
	},
	endedSeveral: (count: number) => `${NUMBER.format(count)} background tasks ended`,
	/** The marker of the note the agent gets after a move in the session's tree. */
	keptState: "The kernel kept its state",
	endedLabel: (words: string) => `${words}, view what the agent was told`,
	/** Over what the agent was told. */
	report: "Report",
};
