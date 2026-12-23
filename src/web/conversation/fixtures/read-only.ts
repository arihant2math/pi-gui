// A session no host has opened yet, as the server reads it from its file: a few messages, and a state that knows
// only what the file says.

import {
	assistant,
	callId,
	clock,
	entries,
	MODEL,
	snapshot,
	system,
	text,
	toolCall,
	toolResult,
	user,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

const count = toolCall(callId("read-only count"), "bash", {
	command: "git shortlog -sn --since='1 month ago' | head -5",
});

const opened = snapshot(
	"read-only",
	entries(
		system(t(0)),
		user(t(0), "Who changed the most in the last month?"),
		assistant(t(1), [count]),
		toolResult(t(2), count, "    48\tMira Okafor\n    31\tJonas Lind\n    12\tdependabot[bot]\n", { durationMs: 52 }),
		assistant(t(1), [text("Mira Okafor with 48 commits, then Jonas Lind with 31. Dependabot made 12.")]),
	),
);

/** The server's read-only snapshot of a session. */
export const readOnly: ConversationFixture = {
	id: "read-only",
	title: "A session not opened yet",
	snapshot: {
		...opened,
		seq: 0,
		live: false,
		state: {
			...opened.state,
			model: {
				provider: MODEL.provider,
				id: MODEL.id,
				name: MODEL.id,
				reasoning: false,
				images: false,
				contextWindow: 0,
			},
			thinkingLevels: [],
			stats: { ...opened.state.stats, contextUsage: undefined },
			gitBranch: undefined,
			tools: [],
			commands: [],
			projectTrusted: false,
			mcp: { servers: [], userFile: "", projectFile: undefined, errors: [] },
		},
	},
};
