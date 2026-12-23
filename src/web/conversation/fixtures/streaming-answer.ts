// An answer being written: the question in the snapshot, then events up to the middle of its text.

import {
	activity,
	ago,
	assistant,
	clock,
	entries,
	events,
	snapshot,
	system,
	text,
	thinking,
	user,
	written,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock(ago(5));

const before = snapshot(
	"streaming-answer",
	entries(system(t(0)), user(t(0), "Why does our Docker image take four minutes to build, and how do I speed it up?")),
	{ activity: activity({ running: true }), speed: { live: 71, last: undefined } },
);

const answer = assistant(t(1), [
	thinking("The usual cause is copying the whole source before installing dependencies, which throws the cache away."),
	text(
		"Most of the four minutes is `npm ci` running again on every build. The Dockerfile copies the whole repository before installing, so any change to any file invalidates the layer that holds `node_modules`.\n\n## Copy the manifests first\n\n```dockerfile\nFROM node:24-slim AS build\nWORKDIR /app\nCOPY package.json package-lock.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n```\n\nNow the install layer is rebuilt only when a dependency changes. Two more things help:\n\n- a `.dockerignore` that leaves out `node_modules`, `dist` and `.git`,\n- a cache mount for npm's download cache, so even a changed lock file doesn't download everything again.",
	),
]);

/** An answer being written. */
export const streamingAnswer: ConversationFixture = {
	id: "streaming-answer",
	title: "An answer being written",
	snapshot: before,
	events: events(before, { type: "turn_start" }, ...written(answer, { keep: 372 })),
};
