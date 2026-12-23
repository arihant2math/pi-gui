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
 * (grep and find both search); a tool without one is named ("Used web_fetch 3 times").
 */
export function runSummary(steps: readonly Step[]): string {
	const tools = new Map<Part | string, { count: number; part: Part }>();
	for (const step of steps) {
		if (step.kind !== "call") continue;
		const summary = cardOf(step).summary;
		const counted = tools.get(summary ?? step.name);
		if (counted !== undefined) counted.count++;
		else {
			const title = toolTitle(step.name);
			const part = summary ?? ((count, place) => messages.usedTool(title, count, place));
			tools.set(summary ?? step.name, { count: 1, part });
		}
	}
	if (tools.size === 0) return messages.thought;
	const parts: string[] = [];
	for (const { count, part } of tools.values()) parts.push(part(count, parts.length === 0 ? "first" : "later"));
	return messages.joined(parts);
}
