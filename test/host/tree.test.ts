// Moving inside a session's tree, and making new sessions from it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { SessionSnapshot } from "../../src/protocol/session.ts";
import { says, startHost, type TestHost } from "./harness.ts";

async function ask(host: TestHost, text: string): Promise<void> {
	await host.request("session.prompt", { text });
	await host.agent("agent_settled");
}

async function nextSnapshot(host: TestHost): Promise<SessionSnapshot> {
	const event = await host.until((each) => each.type === "snapshot");
	assert.ok(event.type === "snapshot");
	return event.snapshot;
}

test("a fork and a clone replace the session with a new file that names its parent", async () => {
	const host = await startHost({ replies: [says("One."), says("Two.")] });
	try {
		await ask(host, "first");
		await ask(host, "second");
		const original = await host.request("session.snapshot", {});
		const points = await host.request("session.forkPoints", {});
		assert.deepEqual(
			points.map((point) => point.text),
			["first", "second"],
		);

		const fork = await host.request("session.fork", { entryId: points[1].entryId, position: "before" });
		assert.equal(fork.cancelled, false);
		assert.equal(fork.editorText, "second");
		assert.notEqual(fork.session, original.sessionId);
		assert.deepEqual(host.replaced, [fork.session]);
		const forked = await nextSnapshot(host);
		assert.equal(forked.sessionId, fork.session);
		assert.equal(forked.header?.parentSession, original.file);
		assert.deepEqual(forked.entries, original.entries.slice(0, forked.entries.length));
		assert.ok(forked.entries.length < original.entries.length, "the fork ends before the chosen message");
		assert.equal(JSON.parse(readFileSync(forked.file as string, "utf8").split("\n")[0]).parentSession, original.file);

		const clone = await host.request("session.fork", { entryId: forked.leafId as string, position: "at" });
		const cloned = await nextSnapshot(host);
		assert.equal(cloned.sessionId, clone.session);
		assert.equal(cloned.header?.parentSession, forked.file);
		assert.deepEqual(cloned.entries, forked.entries);
		assert.equal(host.summaries.at(-1)?.id, clone.session);
	} finally {
		await host.stop();
	}
});

test("navigating moves the leaf, with or without a summary of the branch left behind", async () => {
	const host = await startHost({
		replies: [says("One."), says("Two."), says("Two again."), says("What the branch did.")],
	});
	try {
		await ask(host, "first");
		await ask(host, "second");
		const before = await host.request("session.snapshot", {});
		const [first, second] = await host.request("session.forkPoints", {});

		// Onto a message of the person's: the leaf goes to its parent and the text comes back to be edited.
		const moved = await host.request("session.navigate", { entryId: second.entryId, summarize: false });
		assert.deepEqual(moved, { cancelled: false, aborted: false, editorText: "second" });
		const afterMove = await nextSnapshot(host);
		assert.equal(afterMove.leafId, before.entries.find((entry) => entry.id === second.entryId)?.parentId);
		assert.deepEqual(afterMove.entries, before.entries, "moving writes nothing");

		await ask(host, "second, differently");
		const branched = await host.request("session.snapshot", {});
		const sibling = branched.entries.find(
			(entry) =>
				entry.type === "message" &&
				entry.message.role === "user" &&
				entry.id !== first.entryId &&
				entry.id !== second.entryId,
		);
		assert.equal(sibling?.parentId, afterMove.leafId, "the new message is a sibling of the one left behind");

		const summarized = await host.request("session.navigate", {
			entryId: first.entryId,
			summarize: true,
			instructions: "Keep it short.",
		});
		assert.equal(summarized.cancelled, false);
		const afterSummary = await nextSnapshot(host);
		const leaf = afterSummary.entries.find((entry) => entry.id === afterSummary.leafId);
		assert.ok(leaf?.type === "branch_summary");
		assert.match(leaf.summary, /What the branch did\.$/);
		assert.equal(afterSummary.state.activity.summarizingBranch, false);
		assert.ok(
			host.events.some((event) => event.type === "state" && event.patch.activity?.summarizingBranch === true),
			"the page was told while the summary was written",
		);
	} finally {
		await host.stop();
	}
});

test("a branch summary the person stops answers as stopped, and nothing moves", async () => {
	const host = await startHost({
		tokensPerSecond: 50,
		replies: [says("One."), says("Two."), says("A summary far too long to finish in time. ".repeat(200))],
	});
	try {
		await ask(host, "first");
		await ask(host, "second");
		const before = await host.request("session.snapshot", {});
		const [first] = await host.request("session.forkPoints", {});

		const moving = host.request("session.navigate", { entryId: first.entryId, summarize: true });
		await host.until((event) => event.type === "state" && event.patch.activity?.summarizingBranch === true);
		// While the summary is written, another move is refused and the first keeps its mark.
		await assert.rejects(host.request("session.navigate", { entryId: first.entryId, summarize: false }), /Wait/);
		assert.equal((await host.request("session.snapshot", {})).state.activity.summarizingBranch, true);

		await host.request("session.abortWork", { what: "branchSummary" });
		assert.deepEqual(await moving, { cancelled: true, aborted: true, editorText: undefined });
		const after = await host.request("session.snapshot", {});
		assert.equal(after.leafId, before.leafId);
		assert.deepEqual(after.entries, before.entries);
		assert.equal(after.state.activity.summarizingBranch, false);
	} finally {
		await host.stop();
	}
});

test("moving during a run stops the run and hands back what was queued", async () => {
	const host = await startHost({
		tokensPerSecond: 20,
		replies: [says("One."), says("An answer far too long to finish in time. ".repeat(100))],
	});
	try {
		await ask(host, "first");
		const [first] = await host.request("session.forkPoints", {});
		await host.request("session.prompt", { text: "second" });
		await host.agent("message_update");
		await host.request("session.prompt", { text: "and then this", behavior: "followUp" });

		const moved = await host.request("session.navigate", { entryId: first.entryId, summarize: false });
		assert.deepEqual(moved, { cancelled: false, aborted: false, editorText: "first" });
		const put = host.events.find((event) => event.type === "editor");
		assert.deepEqual(put?.type === "editor" && [put.op, put.text], ["paste", "and then this"]);
		const after = await nextSnapshot(host);
		assert.deepEqual([after.state.activity.running, after.state.queue], [false, { steering: [], followUp: [] }]);
	} finally {
		await host.stop();
	}
});
