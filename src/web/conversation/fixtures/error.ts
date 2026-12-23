// A run that ended with an error after part of an answer was written.

import {
	assistant,
	callId,
	clock,
	entries,
	snapshot,
	system,
	text,
	thinking,
	toolCall,
	toolResult,
	user,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

const log = toolCall(callId("error log"), "bash", { command: "git log --oneline -8 -- src/search" });

/** A run that failed in the middle of its answer. */
export const error: ConversationFixture = {
	id: "error",
	title: "A run that failed",
	snapshot: snapshot(
		"error",
		entries(
			system(t(0)),
			user(t(0), "Why did search get slower last week?"),
			assistant(t(1), [thinking("The history of the search folder will show what changed."), log]),
			toolResult(
				t(3),
				log,
				"9f3c2ab Search: match on product descriptions too\n51d0e77 Search: debounce the input\n2ab91c4 Search: highlight matches\n",
				{ durationMs: 46 },
			),
			assistant(
				t(1),
				[
					text(
						"The slowdown lines up with `9f3c2ab`, which made search match on product descriptions. Descriptions aren't indexed, so every query now",
					),
				],
				{ stopReason: "error", errorMessage: "terminated: read ECONNRESET" },
			),
		),
	),
};
