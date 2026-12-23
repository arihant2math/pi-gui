// The last answer failed and pi waits to try again: two failed attempts, the third due eight seconds after the page
// loads.

import { activity, ago, assistant, clock, entries, snapshot, system, usage, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock(ago(16));
const error = "overloaded_error: Overloaded";
const failed = { stopReason: "error", errorMessage: error, usage: usage(0, 0), durationMs: 640 } as const;

/** Waiting to retry after a failed answer. */
export const retry: ConversationFixture = {
	id: "retry",
	title: "Waiting to retry",
	snapshot: snapshot(
		"retry",
		entries(
			system(t(0)),
			user(t(0), "Rename the `sku` column to `product_code` everywhere."),
			assistant(t(1), [], failed),
			assistant(t(3), [], failed),
		),
		{
			activity: activity({
				running: true,
				retry: { attempt: 2, maxAttempts: 3, until: Date.now() + 8000, error },
			}),
		},
	),
};
