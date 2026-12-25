// Moving inside a session's tree, and making new sessions from it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { SessionSnapshot } from "../../src/protocol/session.ts";
import { messagesOf, says, startHost, type TestHost } from "./harness.ts";

async function ask(host: TestHost, text: string): Promise<void> {
	await host.request("session.prompt", { text });
	await host.agent("agent_settled");
}

async function nextSnapshot(host: TestHost): Promise<SessionSnapshot> {
	const event = await host.until((each) => each.type === "snapshot");
	assert.ok(event.type === "snapshot");
	return event.snapshot;
}

/** Fork the session of `host` and start the new one as the server does: in a host of its own. */
async function fork(host: TestHost, entryId: string, position: "before" | "at") {
	const { start, ...answer } = await host.request("session.fork", { entryId, position });
	assert.ok(start);
	return { answer, forked: await startHost({ start: () => start, replies: [says("In the fork.")] }) };
}

test("a fork and a clone are new sessions with files of their own that name their parent", async () => {
	const host = await startHost({ replies: [says("One."), says("Two.")] });
	const started = [host];
	try {
		await ask(host, "first");
		await ask(host, "second");
		const original = await host.request("session.snapshot", {});
		const points = await messagesOf(host, "user");
		assert.deepEqual(
			points.map((point) => point.text),
			["first", "second"],
		);

		const { answer, forked } = await fork(host, points[1].entryId, "before");
		started.push(forked);
		assert.deepEqual(answer, { cancelled: false, session: undefined, editorText: "second" });
		const before = await forked.request("session.snapshot", {});
		assert.notEqual(before.sessionId, original.sessionId);
		assert.equal(before.cwd, original.cwd);
		assert.equal(before.header?.parentSession, original.file);
		assert.deepEqual(before.entries, original.entries.slice(0, before.entries.length));
		assert.ok(before.entries.length < original.entries.length, "the fork ends before the chosen message");
		assert.equal(JSON.parse(readFileSync(before.file as string, "utf8").split("\n")[0]).parentSession, original.file);

		const { forked: clone } = await fork(forked, before.leafId as string, "at");
		started.push(clone);
		const cloned = await clone.request("session.snapshot", {});
		assert.equal(cloned.header?.parentSession, before.file);
		assert.deepEqual(cloned.entries, before.entries);

		// Before the first message there is no conversation to write yet: the file comes with the first answer.
		const { forked: empty } = await fork(host, points[0].entryId, "before");
		started.push(empty);
		assert.deepEqual([empty.ready.file, await messagesOf(empty, "user")], [undefined, []]);
		await ask(empty, "first, differently");
		const written = await empty.request("session.snapshot", {});
		assert.equal(
			JSON.parse(readFileSync(written.file as string, "utf8").split("\n")[0]).parentSession,
			original.file,
		);

		await assert.rejects(host.request("session.fork", { entryId: "none", position: "at" }), /no such message/);
		const after = await host.request("session.snapshot", {});
		assert.deepEqual([after.sessionId, after.entries], [original.sessionId, original.entries]);
		assert.deepEqual(host.replaced, []);
	} finally {
		for (const each of started) await each.stop();
	}
});

test("a fork during a run leaves the run and what is queued alone", async () => {
	const host = await startHost({
		tokensPerSecond: 20,
		replies: [says("One."), says("An answer far too long to finish in time. ".repeat(100))],
	});
	const started = [host];
	try {
		await ask(host, "first");
		await host.request("session.prompt", { text: "second" });
		await host.agent("message_update");
		await host.request("session.prompt", { text: "steer", behavior: "steer" });
		await host.request("session.prompt", { text: "and then this", behavior: "followUp" });
		const { leafId } = await host.request("session.snapshot", {});

		const { forked } = await fork(host, leafId as string, "at");
		started.push(forked);
		assert.deepEqual(
			(await messagesOf(forked, "user")).map((message) => message.text),
			["first", "second"],
		);
		const copy = await forked.request("session.snapshot", {});
		assert.deepEqual([copy.state.activity.running, copy.state.queue], [false, { steering: [], followUp: [] }]);

		await host.agent("message_update");
		const { state } = await host.request("session.snapshot", {});
		assert.equal(state.activity.running, true);
		assert.deepEqual(state.queue, { steering: ["steer"], followUp: ["and then this"] });
	} finally {
		for (const each of started) await each.stop();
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
		const [first, second] = await messagesOf(host, "user");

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
		const [first] = await messagesOf(host, "user");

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
		const [first] = await messagesOf(host, "user");
		await host.request("session.prompt", { text: "second" });
		await host.agent("message_update");
		await host.request("session.prompt", { text: "and then this", behavior: "followUp" });

		const moved = await host.request("session.navigate", { entryId: first.entryId, summarize: false });
		assert.deepEqual(moved, { cancelled: false, aborted: false, editorText: "first" });
		const put = host.events.find((event) => event.type === "editor");
		assert.deepEqual(put?.type === "editor" && [put.op, put.text], ["front", "and then this"]);
		const after = await nextSnapshot(host);
		assert.deepEqual([after.state.activity.running, after.state.queue], [false, { steering: [], followUp: [] }]);
	} finally {
		await host.stop();
	}
});
