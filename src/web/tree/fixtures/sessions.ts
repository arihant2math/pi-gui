// Hand-written sessions for the tree's fixtures: one chain, a session that went back twice (with a label, a branch
// summary and three branches), and one with two roots.

import type { SessionEntry } from "../../../protocol/session.ts";
import {
	assistant,
	callId,
	chain,
	clock,
	entries,
	type Item,
	text,
	toolCall,
	toolResult,
	user,
} from "../../conversation/fixtures/build.ts";

/** `items` chained after everything in `all`, the first hanging on entry `from`; added to `all` and answered. */
function grow(all: SessionEntry[], from: string | null, ...items: Item[]): SessionEntry[] {
	const added = chain(all, ...items);
	added[0] = { ...added[0]!, parentId: from };
	all.push(...added);
	return added;
}

const SUMMARY = `The user explored a different conversation branch before returning here.
Summary of that exploration:

## Goal
Find out why three-line orders are a cent off.

## Progress
- [x] Rounding each line half up gives 10.05 for the sample order; the receipt says 10.04.
- [ ] Banker's rounding was not tried.

<read-files>
src/cart/total.ts
</read-files>`;

/** One chain: a question, the agent's work, its answer, a follow-up. */
export function oneBranch(): SessionEntry[] {
	const t = clock();
	const read = toolCall(callId("tree one read"), "read", { path: "src/cart/total.ts" });
	const test = toolCall(callId("tree one test"), "bash", { command: "npm test -- cart" });
	return entries(
		user(t(0), "The totals are off by a cent for three-line orders. Find out why."),
		assistant(t(1), [text("I'll read how the total is computed, then run the cart's tests."), read, test]),
		toolResult(
			t(2),
			read,
			"export function total(lines: Line[]) {\n\treturn lines.reduce((sum, line) => sum + round(line.price * line.count), 0);\n}\n",
		),
		toolResult(t(1), test, "12 passed, 1 failed\n", { isError: true }),
		assistant(t(2), [
			text(
				"Each line is rounded before the sum, so three lines can drift by a cent. Rounding once, on the sum, fixes it.",
			),
		]),
		user(t(30), "Do that, and add a test for the three-line order."),
		assistant(t(1), [
			text("Done: `total()` rounds the sum, and `cart.test.ts` has the three-line order. All 14 tests pass."),
		]),
	);
}

/** `severalBranches`, with the entries the fixtures point at. */
export interface Branched {
	entries: SessionEntry[];
	/** The answer the conversation stands on: the end of the third way tried. */
	here: string;
	/** The message that starts the first way tried, on another branch. */
	otherStart: string;
	/** A message of the person's on another branch. */
	otherMessage: string;
	/** An answer on another branch. */
	otherAnswer: string;
}

/** A session that went back twice from the same answer: three ways tried, a label on each, a summary of the first. */
export function severalBranches(): Branched {
	const t = clock();
	const read = toolCall(callId("tree read"), "read", { path: "src/cart/total.ts" });
	const all = entries(
		user(t(0), "The totals are off by a cent for three-line orders. Find out why."),
		assistant(t(1), [text("I'll read how the total is computed."), read]),
		toolResult(t(2), read, "export function total(lines: Line[]) { /* … */ }\n"),
		assistant(t(2), [
			text("Each line is rounded before the sum. There are three ways to fix it; which do you want to try?"),
		]),
	);
	const point = all.at(-1)!.id;
	const test = toolCall(callId("tree test"), "bash", { command: "npm test -- cart" });
	const first = grow(
		all,
		point,
		user(t(40), "Round half up per line"),
		assistant(t(1), [test]),
		toolResult(t(3), test, "12 passed, 1 failed\n", { isError: true }),
		assistant(t(1), [text("Rounding half up per line gives 10.05 for the sample order; the receipt says 10.04.")]),
	);
	const second = grow(
		all,
		point,
		{ at: t(60), type: "branch_summary", fromId: first.at(-1)!.id, summary: SUMMARY, fromHook: false },
		user(t(5), "Use banker's rounding"),
		assistant(t(2), [
			text("Banker's rounding gives 10.04 for the sample order, but 3.34 where the receipt says 3.35."),
		]),
	);
	const edit = toolCall(callId("tree edit"), "edit", {
		path: "src/cart/total.ts",
		edits: [{ oldText: "round(", newText: "(" }],
	});
	const third = grow(
		all,
		point,
		user(t(90), "Sum in integer cents and round once at the end"),
		assistant(t(1), [edit]),
		toolResult(t(2), edit, "Successfully replaced 1 block(s) in src/cart/total.ts."),
		assistant(t(2), [
			text("Summing in cents and rounding once gives 10.04 and 3.35: both receipts match. All 14 tests pass."),
		]),
	);
	const leafId = third.at(-1)!.id;
	// pi's bookmarks: each a `label` entry appended at the leaf, which stays where a person sees it.
	grow(all, leafId, { at: t(20), type: "label", targetId: first[0]!.id, label: "half up" });
	grow(all, all.at(-1)!.id, { at: t(4), type: "label", targetId: leafId, label: "works" });
	return {
		entries: all,
		here: leafId,
		otherStart: first[0]!.id,
		otherMessage: second[1]!.id,
		otherAnswer: first.at(-1)!.id,
	};
}

/** Two roots: a session whose first message was gone back to, and asked again another way. */
export function severalRoots(): SessionEntry[] {
	const t = clock();
	const all: SessionEntry[] = [];
	grow(
		all,
		null,
		user(t(0), "Why does checkout fail on an empty cart?"),
		assistant(t(2), [text("`total()` divides by the line count, which is zero for an empty cart.")]),
	);
	grow(
		all,
		null,
		user(t(50), "Checkout throws for an empty cart. Fix it with a guard clause."),
		assistant(t(2), [text("Added the guard at the top of `total()`: an empty cart's total is 0.")]),
		user(t(20), "Add a test."),
		assistant(t(2), [text("`cart.test.ts` now covers the empty cart.")]),
	);
	return all;
}
