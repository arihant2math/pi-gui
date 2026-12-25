// The session tree's rules: how entries become a tree, which rows each filter shows and where they stand, the search,
// folding, and what selecting an entry does.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEntry } from "../../../protocol/session.ts";
import { assistant, call, toolResult, user } from "../../conversation/model/testing.ts";
import { isForkPoint, isHere, landingOf, leftBehind, standingAt } from "./moves.ts";
import { treeOf } from "./nodes.ts";
import { cycleFilter, nearestRow, segmentStart, type TreeFilter, toggleFilter, treeRows } from "./rows.ts";
import { copyText, entryWords } from "./words.ts";

let tick = 0;

/** An entry `id` under `parent`, each a second after the one made before. */
function entry(id: string, parent: string | null, body: object): SessionEntry {
	const timestamp = new Date(Date.UTC(2026, 0, 1) + tick++ * 1000).toISOString();
	return { id, parentId: parent, timestamp, ...body } as SessionEntry;
}
const you = (id: string, parent: string | null, text: string) =>
	entry(id, parent, { type: "message", message: user(0, text) });
const pi = (id: string, parent: string | null, text: string) =>
	entry(id, parent, { type: "message", message: assistant(0, [{ type: "text", text }]) });
const calling = (id: string, parent: string | null, callId: string) =>
	entry(id, parent, { type: "message", message: assistant(0, [call(callId, "bash", { command: "ls" })]) });
const result = (id: string, parent: string | null, callId: string) =>
	entry(id, parent, { type: "message", message: toolResult(0, callId, "a.txt") });
const label = (id: string, parent: string | null, targetId: string, text: string | undefined) =>
	entry(id, parent, { type: "label", targetId, label: text });

/** u1 > a1 > (u2 > a2 > u4 > a4 | u3 > a3): the session branches at a1, and its leaf is where `leafId` says. */
function branched(): SessionEntry[] {
	return [
		you("u1", null, "first"),
		pi("a1", "u1", "One."),
		you("u2", "a1", "second"),
		pi("a2", "u2", "Two."),
		you("u3", "a1", "second, differently"),
		pi("a3", "u3", "Two again."),
		you("u4", "a2", "third"),
		pi("a4", "u4", "Three."),
	];
}

const view = (filter: TreeFilter = "default", query = "", folded: string[] = []) => ({
	filter,
	query,
	folded: new Set(folded),
});

function drawn(entries: SessionEntry[], leafId: string | null, shown = view()): string[] {
	const signs = { none: " ", rail: "│", tee: "├", corner: "└", outer: "║", start: "┌" };
	return treeRows(treeOf(entries), leafId, shown).rows.map(
		(row) => `${row.guides.map((guide) => signs[guide]).join("")}${row.onPath ? "•" : ""}${row.id}`,
	);
}

test("the tree: children oldest first, an entry without its parent a root, a label the latest set", () => {
	const entries = [
		you("u1", null, "first"),
		pi("a1", "u1", "One."),
		you("lost", "gone", "an entry whose parent isn't in the file"),
		you("u2", "a1", "second"),
		label("l1", "u2", "u1", "start"),
		label("l2", "l1", "a1", "answer"),
		label("l3", "l2", "u1", "the start"),
		label("l4", "l3", "a1", undefined),
	];
	const tree = treeOf(entries);
	assert.deepEqual(
		tree.roots.map((node) => node.entry.id),
		["u1", "lost"],
	);
	assert.deepEqual(
		tree.byId.get("a1")?.children.map((node) => node.entry.id),
		["u2"],
	);
	assert.equal(tree.byId.get("u1")?.label, "the start");
	assert.equal(tree.byId.get("u1")?.labelAt, entries[6]?.timestamp);
	assert.equal(tree.byId.get("a1")?.label, undefined, "a label set to nothing is cleared");
});

test("rows: one chain stands flat; a branch point's children are joined to it, the leaf's branch first", () => {
	assert.deepEqual(drawn(branched().slice(0, 4), "a2"), ["•u1", "•a1", "•u2", "•a2"]);
	assert.deepEqual(drawn(branched(), "a4"), ["•u1", "•a1", "├•u2", "│ •a2", "│ •u4", "│ •a4", "└u3", "  a3"]);
	// The other branch holds the leaf: it comes first, and is the one marked.
	assert.deepEqual(drawn(branched(), "a3"), ["•u1", "•a1", "├•u3", "│ •a3", "└u2", "  a2", "  u4", "  a4"]);
});

test("rows: several roots stand at the start, each with its entries one deeper", () => {
	const entries = [
		you("u1", null, "first"),
		pi("a1", "u1", "One."),
		you("r2", null, "another start"),
		pi("b1", "r2", "Hm."),
	];
	assert.deepEqual(drawn(entries, "b1"), ["•r2", " •b1", "u1", " a1"]);
});

test("rows: nested past what a row draws, a branch leaves out its outer columns in all of its rows", () => {
	// Gone back at every answer: p0 > (r1 > p1 > (r2 > … | l2 > d2) | l1 > d1), the leaf at the deepest.
	const entries = [pi("p0", null, "Start.")];
	for (let level = 1; level <= 8; level++) {
		entries.push(you(`l${level}`, `p${level - 1}`, "one way"), pi(`d${level}`, `l${level}`, "No."));
		entries.push(you(`r${level}`, `p${level - 1}`, "another"), pi(`p${level}`, `r${level}`, "Yes."));
	}
	assert.deepEqual(drawn(entries, "p8").slice(7, 27), [
		"│ │ │ ├•r4",
		"│ │ │ │ •p4",
		"│ │ │ │ ├•r5",
		"║•p5",
		"║├•r6",
		"║│ •p6",
		"║│ ├•r7",
		"║│ │ •p7",
		"║│ │ ├•r8",
		"║│ │ │ •p8",
		"║│ │ └l8",
		"║│ │   d8",
		"║│ └l7",
		"║│   d7",
		"║└l6",
		"║  d6",
		"│ │ │ │ └l5",
		// A branch that doesn't part again keeps its columns.
		"│ │ │ │   d5",
		"│ │ │ └l4",
		"│ │ │   d4",
	]);
	const row = treeRows(treeOf(entries), "p8", view()).rows.find((each) => each.id === "p8");
	assert.equal(row?.depth, 16, "how deep it stands is told in full");

	// The leaf on the outermost branch: the deep ones come last, and no line passes by the rows that leave columns out.
	assert.deepEqual(drawn(entries, "d1").slice(0, 5), ["•p0", "├•l1", "│ •d1", "└r1", "  p1"]);
	assert.deepEqual(drawn(entries, "d1").slice(17, 23), [
		"        ├l5",
		"        │ d5",
		"        └r5",
		"║p5",
		"║├l6",
		"║│ d6",
	]);

	// Branch points right under branches: the first row of those that leave columns out starts its line.
	for (let level = 9; level <= 12; level++) {
		entries.push(you(`l${level}`, `p${level - 1}`, "one way"));
		entries.push(you(`r${level}`, `p${level - 1}`, "another"), pi(`p${level}`, `r${level}`, "Yes."));
	}
	const mine = drawn([you("u", null, "first"), { ...entries[0]!, parentId: "u" }, ...entries.slice(1)], "p12", {
		...view("user-only"),
	});
	assert.deepEqual(mine.slice(9, 18), [
		"││││││││├•r9",
		"│││││││││├•r10",
		"║┌•r11",
		"║│├•r12",
		"║│└l12",
		"║└l11",
		"│││││││││└l10",
		"││││││││└l9",
		"│││││││└l8",
	]);
});

test("filters: what each shows, and a hidden entry leaves no gap", () => {
	const entries = [
		entry("m", null, { type: "model_change", provider: "faux", modelId: "faux-1" }),
		entry("sys", "m", { type: "message", message: { role: "system", content: "You are pi.", timestamp: 0 } }),
		you("u1", "sys", "first"),
		calling("c1", "u1", "call-1"),
		result("t1", "c1", "call-1"),
		pi("a1", "t1", "One."),
		entry("usage", "a1", { type: "usage", kind: "cache_warm", provider: "faux", model: "faux-1", usage: {} }),
		you("u2", "usage", "second"),
		calling("c2", "u2", "call-2"),
		label("l1", "c2", "u1", "start"),
	];
	const ids = (filter: TreeFilter, leaf = "l1") =>
		treeRows(treeOf(entries), leaf, view(filter)).rows.map((row) => row.id);
	// An answer that only calls tools shows nowhere, and state kept beside the conversation (the system prompt, the
	// model, labels) only under "all".
	assert.deepEqual(ids("default"), ["u1", "t1", "a1", "u2"]);
	assert.deepEqual(ids("no-tools"), ["u1", "a1", "u2"]);
	assert.deepEqual(ids("user-only"), ["u1", "u2"]);
	assert.deepEqual(ids("labeled-only"), ["u1"]);
	assert.deepEqual(ids("all"), ["m", "sys", "u1", "t1", "a1", "u2", "l1"]);
	// The leaf always shows, so the position is never lost.
	assert.deepEqual(ids("default", "c2"), ["u1", "t1", "a1", "u2", "c2"]);

	// So does an answer that only calls tools once it has a label, so the label can be found and removed.
	const labeled = (filter: TreeFilter, query = "") =>
		treeRows(treeOf([...entries, label("l2", "l1", "c1", "slow")]), "l2", view(filter, query)).rows.map(
			(row) => row.id,
		);
	assert.deepEqual(labeled("labeled-only"), ["u1", "c1"]);
	assert.deepEqual(labeled("default"), ["u1", "c1", "t1", "a1", "u2"]);
	assert.deepEqual(labeled("default", "slow"), ["c1"]);
	assert.deepEqual(labeled("user-only"), ["u1", "u2"]);

	// Only the person's messages: the branch point is a1, hidden, so its two messages hang on u1.
	assert.deepEqual(drawn(branched(), "a4", view("user-only")), ["•u1", "├•u2", "│ •u4", "└u3"]);
});

test("the search keeps the rows that hold every word, in their text or their label", () => {
	const entries = [...branched(), label("l1", "a4", "a3", "retry here")];
	const found = (query: string) => treeRows(treeOf(entries), "l1", view("default", query)).rows.map((row) => row.id);
	assert.deepEqual(found("second"), ["u2", "u3"]);
	assert.deepEqual(found("SECOND differ"), ["u3"]);
	assert.deepEqual(found("retry"), ["a3"]);
	assert.deepEqual(found("nothing like it"), []);
});

test("a tool's coloured output is searched and copied as it reads, without its escape codes", () => {
	const coloured = "src/\x1b[1mcart.ts\x1b[0m \x1b[31mfailed\x1b[0m\n";
	const entries = [
		you("u1", null, "first"),
		calling("c1", "u1", "call-1"),
		entry("t1", "c1", { type: "message", message: toolResult(0, "call-1", coloured) }),
	];
	const tree = treeOf(entries);
	const found = (query: string) => treeRows(tree, "t1", view("default", query)).rows.map((row) => row.id);
	assert.deepEqual(found("src/cart.ts"), ["t1"], "a word is found though its colour changes inside it");
	assert.deepEqual(found("31m"), []);
	assert.equal(copyText(tree.byId.get("t1")?.entry as SessionEntry), "src/cart.ts failed\n");
});

test("folding hides what hangs under a branch's start; fold-or-up and unfold-or-down move by branch segments", () => {
	const tree = treeOf(branched());
	const open = treeRows(tree, "a4", view());
	assert.deepEqual(
		open.rows.filter((row) => row.foldable).map((row) => row.id),
		["u2", "u3"],
		"a branch point's children fold; an entry inside a chain and a lone root don't",
	);
	const folded = treeRows(tree, "a4", view("default", "", ["u2"]));
	assert.deepEqual(
		folded.rows.map((row) => row.id),
		["u1", "a1", "u2", "u3", "a3"],
	);
	const u2 = folded.rows[2];
	assert.deepEqual([u2?.folded, u2?.hidden, u2?.foldable], [true, 3, true]);
	// The leaf is folded away: the row to stand on is its nearest ancestor that shows.
	assert.equal(nearestRow(folded, tree, "a4"), 2);
	assert.equal(nearestRow(folded, tree, null), 0, "a leaf before everything: the top");

	const at = (id: string) => open.indexOf.get(id) as number;
	assert.equal(segmentStart(open, at("a4"), "up"), at("u2"), "up: the start of the segment the row is in");
	assert.equal(segmentStart(open, at("u2"), "up"), at("u1"), "then the one before");
	assert.equal(segmentStart(open, at("u1"), "down"), at("u2"), "down: the first child of the next branch point");
	assert.equal(segmentStart(open, at("u2"), "down"), at("a4"), "or the end of a branch that doesn't part again");
});

test("pi's filter keys: a filter's key sets it or goes back to the default one; the cycle goes through all five", () => {
	assert.equal(toggleFilter("default", "user-only"), "user-only");
	assert.equal(toggleFilter("user-only", "user-only"), "default");
	assert.equal(cycleFilter("all", 1), "default");
	assert.equal(cycleFilter("default", -1), "all");
});

test("selecting: a message of the person's sends the leaf to its parent, anything else becomes the leaf", () => {
	const entries = branched();
	const tree = treeOf(entries);
	const of = (id: string) => tree.byId.get(id)?.entry as SessionEntry;
	assert.equal(landingOf(of("u2")), "a1");
	assert.equal(landingOf(of("u1")), null, "the first message: before everything");
	assert.equal(landingOf(of("a2")), "a2");
	const sent = entry("x", "a4", { type: "custom_message", customType: "note", content: "hi", display: true });
	assert.equal(landingOf(sent), "a4", "a message an extension sent in the person's place goes back like one");

	// Only the leaf that stays the leaf is "already here": a message of the person's at the leaf still moves it.
	assert.equal(isHere(tree, of("a4"), "a4"), true);
	assert.equal(isHere(tree, of("a2"), "a4"), false);
	assert.equal(isHere(tree, of("u4"), "u4"), false);
	// A label just set is the leaf: the conversation still stands on the entry before it, and leaves nothing behind.
	const labeled = treeOf([...entries, label("l1", "a4", "u1", "start")]);
	assert.equal(standingAt(labeled, "l1"), "a4");
	assert.equal(isHere(labeled, of("a4"), "l1"), true);
	assert.equal(leftBehind(labeled, "l1", "a4"), 0);
	assert.equal(leftBehind(labeled, "l1", "a2"), 2);
	assert.equal(treeRows(labeled, "l1", view()).rows.find((row) => row.here)?.id, "a4");

	// What a move leaves behind is what pi summarizes: from the old leaf back to where the paths part.
	assert.equal(leftBehind(tree, "a4", "a1"), 4, "back along the path: everything after the new leaf");
	assert.equal(leftBehind(tree, "a4", "a3"), 4, "to another branch: this branch up to the branch point");
	assert.equal(leftBehind(tree, "a2", "a4"), 0, "on along the same path: nothing");
	assert.equal(leftBehind(tree, "a4", null), 6, "before everything: the whole path");
	assert.equal(leftBehind(tree, null, "a4"), 0);

	assert.equal(isForkPoint(of("u2")), true);
	assert.equal(isForkPoint(of("a2")), false);
});

test("a background task's report says once which task and how it ended; the search and Copy take all it told", () => {
	const told = "Background task `ticker` failed after 20.7 seconds.\nError:\nno such table";
	const task = (name: string) => ({ name, status: "error", durationMs: 20_700 });
	const report = (id: string, details?: object) =>
		entry(id, null, { type: "custom_message", customType: "codemode-task", content: told, display: true, details });
	const entries = [
		report("one", { tasks: [task("ticker")] }),
		report("two", { tasks: [task("ticker"), task("build")] }),
		report("note"),
	];
	const tree = treeOf(entries);
	assert.deepEqual(
		entries.map((each) => entryWords(each, tree)).map(({ lead, text, end }) => [lead, text, end]),
		[
			[undefined, "Background task ticker", "failed · 20.7s"],
			[undefined, "2 background tasks ended", undefined],
			[undefined, "The kernel kept its state", undefined],
		],
	);
	assert.equal(treeRows(tree, null, view("default", "ticker failed ·")).rows.length, 1);
	assert.equal(treeRows(tree, null, view("default", "no such table")).rows.length, 3);
	assert.equal(copyText(entries[0] as SessionEntry), told);
});

test("a row's words and what Copy takes: a tool's result is its call, an answer without text says how it ended", () => {
	const entries = [
		you("u1", null, "first\n\twith a second line"),
		calling("c1", "u1", "call-1"),
		result("t1", "c1", "call-1"),
		entry("a1", "t1", { type: "message", message: assistant(0, [], { stopReason: "aborted" }) }),
		entry("a2", "a1", {
			type: "message",
			message: assistant(0, [], { stopReason: "error", errorMessage: "Overloaded" }),
		}),
		entry("s", "a2", {
			type: "branch_summary",
			fromId: "a1",
			summary:
				"The user explored a different conversation branch before returning here.\nSummary of that exploration:\n\n## Goal\nTry it.",
		}),
	];
	const tree = treeOf(entries);
	const words = (id: string) => entryWords(tree.byId.get(id)?.entry as SessionEntry, tree);
	assert.deepEqual([words("u1").kind, words("u1").text], ["you", "first with a second line"]);
	assert.deepEqual(
		[words("t1").kind, words("t1").call?.name, words("t1").call?.args],
		["call", "bash", { command: "ls" }],
	);
	assert.equal(words("a1").text, "Stopped");
	assert.deepEqual([words("a2").text, words("a2").failed], ["Overloaded", true]);
	assert.deepEqual([words("s").lead, words("s").text], ["Branch summary", "Goal Try it."]);
	assert.equal(copyText(tree.byId.get("u1")?.entry as SessionEntry), "first\n\twith a second line");
	assert.equal(copyText(tree.byId.get("a2")?.entry as SessionEntry), "Overloaded");
	assert.equal(copyText(tree.byId.get("c1")?.entry as SessionEntry), undefined);
});
