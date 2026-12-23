// A conversation compacted in the middle, with messages after it; and the same just before, while it is compacted.

import {
	activity,
	assistant,
	callId,
	chain,
	clock,
	entries,
	snapshot,
	system,
	text,
	thinking,
	toolCall,
	toolResult,
	usage,
	user,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

const schema = toolCall(callId("compaction schema"), "read", { path: "db/schema.sql", offset: 40, limit: 60 });
const migrate = toolCall(callId("compaction migrate"), "bash", { command: "npm run migrate -- --dry-run" });
const write = toolCall(callId("compaction write"), "write", {
	path: "db/migrations/0042_order_currency.sql",
	content:
		"ALTER TABLE orders ADD COLUMN currency char(3);\nUPDATE orders SET currency = 'EUR' WHERE currency IS NULL;\nALTER TABLE orders ALTER COLUMN currency SET NOT NULL;\n",
});

const before = entries(
	system(t(0)),
	user(t(0), "Orders need a currency. Add the column, backfill it, and make the API return it."),
	assistant(t(1), [
		thinking("The schema first, then how migrations are run here, so the new one matches the others."),
		schema,
		migrate,
	]),
	toolResult(
		t(3),
		schema,
		"CREATE TABLE orders (\n\tid uuid PRIMARY KEY,\n\tcustomer_id uuid NOT NULL REFERENCES customers (id),\n\ttotal_cents integer NOT NULL,\n\tplaced_at timestamptz NOT NULL DEFAULT now()\n);\n\n[112 more lines in file. Use offset=100 to continue.]",
		{ durationMs: 2 },
	),
	toolResult(t(1), migrate, "41 migrations applied, 0 pending.\n", { durationMs: 1840 }),
	assistant(t(1), [
		text("There's no currency anywhere yet. I'll add it in three steps so the backfill can't fail on old rows."),
		write,
	]),
	toolResult(t(4), write, "Successfully wrote to db/migrations/0042_order_currency.sql", { durationMs: 2 }),
	assistant(
		t(1),
		[
			text(
				"The migration adds `orders.currency`, sets it to `EUR` for the 18,204 existing orders, then makes it required. Next is the API: `GET /orders/:id` and the list endpoint.",
			),
		],
		{ usage: usage(8, 61, 186_420, 912) },
	),
);

const summary = `## Goal
Give every order a currency: add the column, backfill existing orders, and return it from the orders API.

## Constraints & Preferences
- Existing orders are all in euros.
- Migrations are plain SQL files in \`db/migrations\`, run with \`npm run migrate\`.

## Progress
### Done
- [x] Read \`db/schema.sql\`: \`orders\` had no currency column.
- [x] Wrote \`db/migrations/0042_order_currency.sql\`: adds \`currency char(3)\`, sets \`EUR\` on existing rows, then \`NOT NULL\`.

### In Progress
- [ ] Return \`currency\` from \`GET /orders/:id\` and \`GET /orders\`.

### Blocked
- (none)

## Key Decisions
- **Three steps in one migration:** add nullable, backfill, then require, so the migration can't fail on old rows.
- **ISO 4217 codes** in a \`char(3)\`, not a lookup table.

## Next Steps
1. Add \`currency\` to \`OrderRow\` and \`toOrderJson\` in \`src/orders/serialize.ts\`.
2. Update the API tests' fixtures.
3. Run the migration against the staging copy.

## Critical Context
- The dry run reported 41 migrations applied and none pending before 0042.

<read-files>
db/schema.sql
</read-files>

<modified-files>
db/migrations/0042_order_currency.sql
</modified-files>`;

const edit = toolCall(callId("compaction edit"), "edit", {
	path: "src/orders/serialize.ts",
	edits: [
		{
			oldText: "\t\ttotalCents: row.total_cents,\n",
			newText: "\t\ttotalCents: row.total_cents,\n\t\tcurrency: row.currency,\n",
		},
	],
});

const after = chain(
	before,
	{
		at: t(38),
		type: "compaction",
		summary,
		firstKeptEntryId: before.at(-1)!.id,
		tokensBefore: 187_401,
		details: { readFiles: ["db/schema.sql"], modifiedFiles: ["db/migrations/0042_order_currency.sql"] },
		usage: usage(4, 602, 0, 16_034),
		fromHook: false,
	},
	user(t(20), "Go on with the API."),
	assistant(t(1), [edit]),
	toolResult(t(3), edit, "Successfully replaced 1 block(s) in src/orders/serialize.ts.", {
		durationMs: 4,
		details: {
			diff: "    ...\n 21 \t\tid: row.id,\n 22 \t\tcustomerId: row.customer_id,\n 23 \t\ttotalCents: row.total_cents,\n+24 \t\tcurrency: row.currency,\n 25 \t\tplacedAt: row.placed_at.toISOString(),\n 26 \t};\n    ...",
			patch: "--- src/orders/serialize.ts\n+++ src/orders/serialize.ts\n@@ -21,5 +21,6 @@\n \t\tid: row.id,\n \t\tcustomerId: row.customer_id,\n \t\ttotalCents: row.total_cents,\n+\t\tcurrency: row.currency,\n \t\tplacedAt: row.placed_at.toISOString(),\n \t};\n",
			firstChangedLine: 24,
		},
	}),
	assistant(t(1), [
		text(
			"Both endpoints go through `toOrderJson`, so they now return `currency`. The API tests still expect the old shape; I'll update their fixtures next.",
		),
	]),
);

/** A conversation with a compaction in the middle. */
export const compaction: ConversationFixture = {
	id: "compaction",
	title: "A compacted conversation",
	snapshot: snapshot("compaction", [...before, ...after]),
};

/** The same conversation while it is compacted. */
export const compacting: ConversationFixture = {
	id: "compacting",
	title: "Compacting",
	snapshot: snapshot("compacting", before, { activity: activity({ running: true, compacting: "threshold" }) }),
};
