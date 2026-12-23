// A run the person stopped while a tool call was being written: the call has no result.

import { assistant, callId, clock, entries, snapshot, system, text, toolCall, toolResult, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

const count = toolCall(callId("stopped count"), "bash", { command: "ls public/images/products | wc -l" });
const convert = toolCall(callId("stopped convert"), "bash", {
	command: 'find public/images/products -name "*.png" -exec cwebp -q 82 {} -o {}.webp \\;',
	timeout: 600,
});

/** A run that was stopped. */
export const stopped: ConversationFixture = {
	id: "stopped",
	title: "A run that was stopped",
	snapshot: snapshot(
		"stopped",
		entries(
			system(t(0)),
			user(t(0), "Convert the product images to WebP."),
			assistant(t(1), [count]),
			toolResult(t(2), count, "    1284\n", { durationMs: 18 }),
			assistant(
				t(1),
				[
					text("There are 1,284 images. I'll convert them in place and keep the PNGs until you've looked."),
					convert,
				],
				{
					stopReason: "aborted",
					errorMessage: "Operation aborted",
				},
			),
		),
	),
};
