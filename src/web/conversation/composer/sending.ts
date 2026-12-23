// What a message does when it is sent, and what Stop stops: the composer's rules over a session's activity, as pi's
// own editor has them. A built-in slash command runs, a `!` line is the person's command, a message during a
// compaction waits in the page, anything else goes to pi (which expands templates and skills and runs extension
// commands itself).

import type { Activity, CommandInfo } from "../../../protocol/session.ts";
import { type SlashCommand, slashCommand } from "./slash-commands.ts";

/** How a message sent while a run goes on reaches it: at its next step, or once it ended. */
export type Behavior = "steer" | "followUp";

/** What sending a message does. */
export type Sending =
	| { kind: "nothing" }
	| { kind: "command"; command: SlashCommand; args: string }
	| { kind: "bash"; command: string; excludeFromContext: boolean }
	/** pi takes no message while it compacts: the page keeps it until then. */
	| { kind: "hold" }
	| { kind: "prompt"; behavior: Behavior | undefined };

/** A text's `/name args`, where it has that shape. */
export function slashOf(text: string): { name: string; args: string } | undefined {
	const match = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(text);
	return match === null ? undefined : { name: match[1]!, args: match[2] ?? "" };
}

/** Whether `text` is a `!` line: the person's own command. */
export function isBash(text: string): boolean {
	return text.trimStart().startsWith("!");
}

/** What sending `text` (trimmed), with or without pictures, does now; `how` is the key or button that sent it. */
export function sendingOf(
	text: string,
	pictures: boolean,
	how: Behavior,
	activity: Activity,
	commands: readonly CommandInfo[],
): Sending {
	if (text === "") return pictures ? promptOrHold(false, how, activity) : { kind: "nothing" };
	const slash = slashOf(text);
	const builtIn = slash === undefined ? undefined : slashCommand(slash.name);
	if (slash !== undefined && builtIn !== undefined) return { kind: "command", command: builtIn, args: slash.args };
	if (text.startsWith("!")) {
		const excludeFromContext = text.startsWith("!!");
		const command = text.slice(excludeFromContext ? 2 : 1).trim();
		return command === "" ? { kind: "nothing" } : { kind: "bash", command, excludeFromContext };
	}
	// pi runs an extension's command at once, also while it compacts.
	const extension =
		slash !== undefined && commands.some((each) => each.kind === "extension" && each.name === slash.name);
	return promptOrHold(extension, how, activity);
}

function promptOrHold(extension: boolean, how: Behavior, activity: Activity): Sending {
	if (!extension && isCompacting(activity)) return { kind: "hold" };
	return { kind: "prompt", behavior: activity.running ? how : undefined };
}

/** Whether pi compacts or summarizes a branch: it takes no message until that ended. */
export function isCompacting(activity: Activity): boolean {
	return activity.compacting !== undefined || activity.summarizingBranch;
}

/** What Stop and Escape stop. */
export type Stopping = "retry" | "compaction" | "branchSummary" | "run" | "bash";

/**
 * What Stop stops now, in pi's order: a retry's wait and a compaction take Escape over from the run they are part
 * of, the person's own command comes after the agent's work. `undefined`: nothing goes on.
 */
export function stoppingOf(activity: Activity): Stopping | undefined {
	if (activity.retry !== undefined) return "retry";
	if (activity.compacting !== undefined) return "compaction";
	if (activity.summarizingBranch) return "branchSummary";
	if (activity.running) return "run";
	if (activity.bash) return "bash";
	return undefined;
}
