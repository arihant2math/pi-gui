// A session's shape as bones, and the entries they become: each bone says which entry it hangs on, when it came and
// what kind it is; `inflate` gives each the fixtures' own words (the web shop of the other fixtures), so a tree of any
// shape, a real session's or a made-up one of thousands of entries, can be drawn with nothing of anyone's in it.

import type { AssistantMessage, ToolCall } from "@earendil-works/pi-ai";
import type { SessionEntry } from "../../../protocol/session.ts";

/**
 * One entry's bone: the index of its parent (-1 for a root), the seconds since the session began, its kind, and what
 * the kind needs. `m` a model change; `l` a thinking level; `s` the system prompt; `u` a message of the person's;
 * `h` their own command; `x` an extension's message; `b` a branch summary; `c` a compaction (the index of the first
 * entry kept, the tokens before); `e` a context edit and `t` a label (the index of their target); `a` an answer
 * (whether it has text, its tools' names, how it stopped, the tokens it filled); `r` a tool's result (its answer's
 * index, which of the answer's calls, whether it failed); `o` anything else.
 */
export type Bone = readonly [parent: number, at: number, kind: string, ...more: (number | string)[]];

const START = Date.UTC(2026, 10, 20, 9, 12);

const ASKED = [
	"Orders need a currency. Add the column, backfill it, and make the API return it.",
	"Why does checkout fail on an empty cart?",
	"Go on with the API.",
	"Try the guard clause instead of the early return.",
	"The totals are off by a cent for three-line orders. Find out why.",
	"OK, your changes are committed. Do the list endpoint next.",
	"What's left now? Explain the flow as it is.",
	"Do the first one.",
	"Round per order, not per line.",
	"Run the tests again and fix what fails.",
];

const ANSWERED = [
	"There's no currency anywhere yet. I'll add it in three steps so the backfill can't fail on old rows.",
	"The cart is empty when `total()` divides by its line count; a guard at the top fixes it.",
	"Both endpoints go through `toOrderJson`, so they now return `currency`.",
	"The rounding happens per line and again on the sum. Rounding once, on the sum, gives the right cent.",
	"All 214 tests pass. The list endpoint returns the new field and the fixtures are updated.",
	"Two things are left: the migration against the staging copy, and the admin view's column.",
	"The guard clause reads better and keeps the happy path unindented. I changed both call sites.",
];

const PATHS = [
	"src/orders/serialize.ts",
	"src/cart/total.ts",
	"db/schema.sql",
	"src/api/orders.ts",
	"test/cart.test.ts",
	"db/migrations/0042_order_currency.sql",
	"src/checkout/guard.ts",
	"README.md",
];

const COMMANDS = ["npm test", "npm run migrate -- --dry-run", "git status --short", "rg currency src", "npm run lint"];

const SUMMARY = `The user explored a different conversation branch before returning here.
Summary of that exploration:

## Goal
Give every order a currency and return it from the orders API.

## Progress
- [x] Added \`orders.currency\` in a three-step migration.
- [ ] The list endpoint still returns the old shape.

## Key Decisions
- ISO 4217 codes in a \`char(3)\`, not a lookup table.

<read-files>
db/schema.sql
</read-files>

<modified-files>
db/migrations/0042_order_currency.sql
</modified-files>`;

const COMPACTED = `## Goal
Give every order a currency: add the column, backfill existing orders, and return it from the orders API.

## Progress
### Done
- [x] Wrote \`db/migrations/0042_order_currency.sql\`.
- [x] \`toOrderJson\` returns \`currency\`.

### In Progress
- [ ] Update the API tests' fixtures.

## Next Steps
1. Run the migration against the staging copy.

<read-files>
db/schema.sql
src/orders/serialize.ts
</read-files>

<modified-files>
db/migrations/0042_order_currency.sql
</modified-files>`;

const NO_USAGE = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

/** The id of the `index`-th entry, in the shape of pi's: eight hex digits. */
export function boneId(index: number): string {
	return (Math.imul(index + 1, 0x9e3779b1) >>> 0).toString(16).padStart(8, "0");
}

function argsOf(tool: string, n: number): ToolCall["arguments"] {
	const path = PATHS[n % PATHS.length]!;
	switch (tool) {
		case "bash":
			return { command: COMMANDS[n % COMMANDS.length]! };
		case "grep":
			return { pattern: "currency", path: "src" };
		case "find":
			return { pattern: "*.test.ts", path: "test" };
		case "ls":
			return { path: "src" };
		case "edit":
			return { path, edits: [{ oldText: "total", newText: "sum" }] };
		case "write":
			return { path, content: "export const currency = 'EUR';\n" };
		default:
			return { path };
	}
}

/** The entries of `bones`, in order. */
export function inflate(bones: readonly Bone[]): SessionEntry[] {
	const pick = <T>(pool: readonly T[], n: number): T => pool[n % pool.length]!;
	let asked = 0;
	let answered = 0;
	return bones.map((bone, index): SessionEntry => {
		const [parent, at, kind, ...more] = bone;
		const time = START + at * 1000;
		const base = {
			id: boneId(index),
			parentId: parent < 0 ? null : boneId(parent),
			timestamp: new Date(time).toISOString(),
		};
		const message = (message: object) => ({ ...base, type: "message", message }) as SessionEntry;
		switch (kind) {
			case "m":
				return {
					...base,
					type: "model_change",
					provider: "anthropic",
					modelId: index === 0 ? "claude-opus-5-5" : "claude-sonnet-5",
				};
			case "l":
				return { ...base, type: "thinking_level_change", thinkingLevel: "high" };
			case "s":
				return message({ role: "system", content: "You are pi.", timestamp: time });
			case "u":
				return message({ role: "user", content: pick(ASKED, asked++), timestamp: time });
			case "h":
				return message({
					role: "bashExecution",
					command: pick(COMMANDS, index),
					output: "",
					exitCode: 0,
					cancelled: false,
					truncated: false,
					timestamp: time,
				});
			case "x":
				return {
					...base,
					type: "custom_message",
					customType: "codemode-task",
					content: "Background task `restore` finished after 41.3 seconds.\nValue:\nthe staging copy is restored",
					display: true,
					details: { tasks: [{ name: "restore", status: "ok", durationMs: 41_300 }] },
				};
			case "b":
				return {
					...base,
					type: "branch_summary",
					fromId: base.parentId ?? "root",
					summary: SUMMARY,
					fromHook: false,
				};
			case "c":
				return {
					...base,
					type: "compaction",
					summary: COMPACTED,
					firstKeptEntryId: boneId(Number(more[0])),
					tokensBefore: Number(more[1]),
					details: {
						readFiles: ["db/schema.sql", "src/orders/serialize.ts"],
						modifiedFiles: ["db/migrations/0042_order_currency.sql"],
					},
					fromHook: false,
				};
			case "e":
				return { ...base, type: "context_edit", targetId: boneId(Number(more[0])), replacement: null };
			case "t":
				return {
					...base,
					type: "label",
					targetId: boneId(Number(more[0])),
					label: String(more[1] ?? "checkpoint"),
				};
			case "a": {
				const [text, tools, stop, tokens] = more;
				const names = String(tools).split(",").filter(Boolean);
				const content: AssistantMessage["content"] = [];
				if (text === 1) content.push({ type: "text", text: pick(ANSWERED, answered++) });
				names.forEach((name, n) => {
					content.push({ type: "toolCall", id: `call-${index}-${n}`, name, arguments: argsOf(name, index + n) });
				});
				const stopReason =
					({ s: "stop", t: "toolUse", e: "error", a: "aborted", n: "length" } as const)[String(stop)] ?? "stop";
				return message({
					role: "assistant",
					content,
					api: "anthropic-messages",
					provider: "anthropic",
					model: "claude-opus-5-5",
					usage: { ...NO_USAGE, totalTokens: Number(tokens ?? 0) },
					stopReason,
					errorMessage:
						stopReason === "error" ? "prompt is too long: 212,804 tokens > 200,000 maximum" : undefined,
					timestamp: time,
				});
			}
			case "r": {
				const [answer, n, failed] = more;
				const made = bones[Number(answer)];
				const name = String(made?.[4] ?? "").split(",")[Number(n)] ?? "tool";
				return message({
					role: "toolResult",
					toolCallId: `call-${answer}-${n}`,
					toolName: name,
					content: [{ type: "text", text: failed === 1 ? "exit 1" : "ok" }],
					isError: failed === 1,
					timestamp: time,
				});
			}
			default:
				return { ...base, type: "custom", customType: "codemode-store" };
		}
	});
}

/** The bones of a session gone back at every answer: `levels` branch points, each on the second way of the last. */
export function nestedSession(levels: number): Bone[] {
	const bones: Bone[] = [
		[-1, 0, "u"],
		[0, 20, "a", 1, "", "s", 4000],
	];
	for (let level = 0; level < levels; level++) {
		const point = bones.length - 1;
		for (let way = 0; way < 2; way++) {
			bones.push([point, bones.length * 20, "u"]);
			bones.push([bones.length - 1, bones.length * 20, "a", 1, "", "s", 4000]);
		}
	}
	return bones;
}

/**
 * The bones of a long session with many branches: `turns` exchanges (a message, a few tool calls, an answer), the
 * person going back to an earlier message every so often to try another way.
 */
export function longSession(turns: number): Bone[] {
	const bones: Bone[] = [[-1, 0, "m"]];
	// The entry each message of the person's hangs on, so a later one can go back there.
	const before: number[] = [];
	let leaf = 0;
	let at = 0;
	const add = (kind: string, ...more: (number | string)[]) => {
		at += 20;
		bones.push([leaf, at, kind, ...more]);
		leaf = bones.length - 1;
	};
	for (let turn = 0; turn < turns; turn++) {
		// Now and then the person goes back: a few messages for another try, or far, to an early point of the session.
		if (turn % 37 === 36) leaf = before[turn % 3 === 0 ? before.length - 12 : 5 + (turn % 11)] ?? leaf;
		before.push(leaf);
		add("u");
		for (let step = 0; step < 1 + (turn % 3); step++) {
			const tool = ["read", "bash", "edit", "grep"][(turn + step) % 4]!;
			add("a", 0, tool, "t", 0);
			add("r", leaf, 0, 0);
		}
		add("a", 1, "", "s", 4000 + turn * 40);
	}
	return bones;
}
