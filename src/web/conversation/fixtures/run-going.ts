// A run going on: a message, thinking and two finished calls in the snapshot, then events in pi's order: an answer
// with more thinking and a command, written piece by piece, its entry, and the command running with output so far.

import {
	activity,
	ago,
	appended,
	assistant,
	callId,
	chain,
	clock,
	entries,
	events,
	snapshot,
	system,
	thinking,
	toolCall,
	toolResult,
	user,
	written,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock(ago(50));

const read = toolCall(callId("run-going read"), "read", { path: "src/cart/totals.ts" });
const search = toolCall(callId("run-going search"), "bash", { command: 'rg -n "toFixed|Math.round" src/cart' });

const before = snapshot(
	"run-going",
	entries(
		system(t(0)),
		user(t(0), "The cart total is off by a cent on some orders. Find out why and fix it."),
		assistant(t(1), [
			thinking(
				"A cent off usually means rounding per line instead of once at the end, or floats used for money. I'll read how the total is computed and look for every place that rounds.",
			),
			read,
			search,
		]),
		toolResult(
			t(4),
			read,
			'import type { CartLine } from "./types.ts";\n\nexport function lineTotal(line: CartLine): number {\n\treturn Number((line.unitPrice * line.quantity * (1 + line.taxRate)).toFixed(2));\n}\n\nexport function cartTotal(lines: CartLine[]): number {\n\treturn lines.reduce((sum, line) => sum + lineTotal(line), 0);\n}\n',
			{ durationMs: 3 },
		),
		toolResult(
			t(0),
			search,
			"src/cart/totals.ts:4:\treturn Number((line.unitPrice * line.quantity * (1 + line.taxRate)).toFixed(2));\nsrc/cart/discounts.ts:18:\tconst off = Math.round(subtotal * rate * 100) / 100;\n",
			{ durationMs: 31 },
		),
	),
	{ activity: activity({ running: true }) },
);

const test = toolCall(callId("run-going test"), "bash", { command: "npm test -- cart", timeout: 120 });
const next = assistant(t(1), [
	thinking(
		"Each line is rounded on its own and the rounded lines are summed, so three lines of 0.335 give 1.02 where the order's real total rounds to 1.01. Before I change it I'll run the cart tests to see what they pin down.",
	),
	test,
]);
const started = "\n> webshop@2.14.0 test\n> node --test src/cart\n\n";
const passed =
	"✔ lineTotal multiplies price, quantity and tax (1.2ms)\n✔ cartTotal of an empty cart is 0 (0.2ms)\n✔ discounts apply before tax (0.9ms)\n";

/** A run going on, with a command running. */
export const runGoing: ConversationFixture = {
	id: "run-going",
	title: "A run going on",
	snapshot: before,
	events: events(
		before,
		{ type: "turn_start" },
		...written(next),
		appended(chain(before.entries, next)[0]!),
		{ type: "tool_execution_start", toolCallId: test.id, toolName: test.name, args: test.arguments },
		{
			type: "tool_execution_update",
			toolCallId: test.id,
			toolName: test.name,
			args: test.arguments,
			partialResult: { content: [], details: undefined },
		},
		{
			type: "tool_execution_update",
			toolCallId: test.id,
			toolName: test.name,
			args: test.arguments,
			partialResult: { content: [{ type: "text", text: started }], details: {} },
		},
		{
			type: "tool_execution_update",
			toolCallId: test.id,
			toolName: test.name,
			args: test.arguments,
			partialResult: { content: [{ type: "text", text: started + passed }], details: {} },
		},
	),
};
