// A call's words and a run's summary, from the tools' cards. Pure: the cards are registered by `cards.ts`, which
// `call-words.tsx` imports, so every view that draws these words has them. The summary joins as Pi Roam's
// `activityWords` (plugins/transcript/cards.ts).

import type { Call, Step } from "../model/rows.ts";
import { isGoing } from "./call-text.ts";
import { type CallPlace, type Label, registeredCard, type ToolCard } from "./card.ts";
import { fallbackWords, toolTitle } from "./fallback-words.ts";
import { messages } from "./messages.ts";

function cardOf(call: Call): ToolCard {
	return registeredCard(call.name) ?? fallbackWords;
}

/** A call's words: its card's `running` words while it is written or runs, else its `describe` words. */
export function callLabel(call: Call, place: CallPlace): Label {
	const card = cardOf(call);
	return (isGoing(call) ? card.running?.(call, place) : undefined) ?? card.describe(call, place);
}

/**
 * The call that speaks for a script: when every call the script made is of one family of tools (`ToolCard.family`),
 * the newest of them, the one still running before one that is over. None for a script of mixed or no calls.
 */
export function speakerOf(script: Call): Call | undefined {
	const family = script.nested.length === 0 ? undefined : registeredCard(script.nested[0]!.name)?.family;
	if (family === undefined) return undefined;
	if (script.nested.some((call) => registeredCard(call.name)?.family !== family)) return undefined;
	return script.nested.findLast(isGoing) ?? script.nested.at(-1);
}

/** How a call ended when not well, in a word: a failed call's from its card ("exit 1"), else "failed"; "stopped". */
export function callFailure(call: Call): string | undefined {
	if (call.status === "stopped") return messages.stopped;
	if (call.status !== "failed") return undefined;
	return cardOf(call).failure?.(call) ?? messages.failed;
}

type Part = NonNullable<ToolCard["summary"]>;

/**
 * A settled run's summary: one part per tool in the order the tools were first called, each told its place ("Ran 4
 * commands, edited 2 files"); "Thought" for a run without calls. Tools whose cards share one `summary` count together
 * (grep and find both search); a tool without one is named ("Used web_fetch 3 times"). A script whose calls speak
 * for it (`speakerOf`) counts as those calls.
 */
export function runSummary(steps: readonly Step[]): string {
	const tools = new Map<Part | string, { count: number; part: Part }>();
	const count = ({ name }: Call) => {
		const summary = (registeredCard(name) ?? fallbackWords).summary;
		const counted = tools.get(summary ?? name);
		if (counted !== undefined) counted.count++;
		else {
			const title = toolTitle(name);
			const part = summary ?? ((count, place) => messages.usedTool(title, count, place));
			tools.set(summary ?? name, { count: 1, part });
		}
	};
	for (const step of steps) {
		if (step.kind !== "call") continue;
		// A script that its calls speak for counts as those calls.
		if (speakerOf(step) === undefined) count(step);
		else step.nested.forEach(count);
	}
	if (tools.size === 0) return messages.thought;
	const parts: string[] = [];
	for (const { count, part } of tools.values()) parts.push(part(count, parts.length === 0 ? "first" : "later"));
	return messages.joined(parts);
}
