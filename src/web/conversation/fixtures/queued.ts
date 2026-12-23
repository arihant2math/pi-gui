// A run going on with messages waiting: one to steer it, two to follow it, one of them long.

import {
	activity,
	ago,
	assistant,
	callId,
	clock,
	entries,
	snapshot,
	system,
	text,
	toolCall,
	toolResult,
	user,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock(ago(70));

const list = toolCall(callId("queued list"), "bash", { command: "ls src/orders && wc -l src/orders/*.ts" });
const tests = toolCall(callId("queued tests"), "bash", { command: "npm test -- orders", timeout: 300 });

/** A run going on with three messages queued. */
export const queued: ConversationFixture = {
	id: "queued",
	title: "Messages waiting",
	snapshot: snapshot(
		"queued",
		entries(
			system(t(0)),
			user(t(0), "Split src/orders/service.ts into smaller modules. It's 900 lines."),
			assistant(t(1), [
				text("I'll look at what's in the file and what the tests cover before moving anything."),
				list,
			]),
			toolResult(
				t(3),
				list,
				"index.ts\nservice.ts\nservice.test.ts\ntypes.ts\n      12 src/orders/index.ts\n     914 src/orders/service.ts\n     388 src/orders/service.test.ts\n      76 src/orders/types.ts\n    1390 total\n",
			),
			assistant(t(1), [tests]),
		),
		{
			activity: activity({ running: true }),
			queue: {
				steering: ["Keep the public exports of src/orders/index.ts as they are."],
				followUp: [
					"Then update the README's section on orders.",
					"After that, look at the refund flow: refunds over the original amount should be rejected in the service, not only in the form. Add a test for a partial refund followed by one that would exceed the total, and one for a refund in a different currency than the order's. If the payment provider's client already checks this, say so and leave it.",
				],
			},
		},
	),
};
