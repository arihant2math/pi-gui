// A compaction: the page starts over from a fresh snapshot, and what the person sends meanwhile waits for its end.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { says, startHost } from "./harness.ts";

const LONG = "lorem ipsum dolor sit amet ".repeat(200);

test("a compaction pushes a snapshot, and a message sent during it is held and then sent", async () => {
	const host = await startHost({
		tokensPerSecond: 4000,
		// pi summarizes with two requests here, the history and the turn it splits; then comes the held message's answer.
		replies: [
			says(LONG),
			says(LONG),
			says(LONG),
			says("What happened so far."),
			says("The turn."),
			says("Carrying on."),
		],
		// Keep so little that three exchanges are enough to compact.
		prepare: ({ agentDir }) =>
			writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ compaction: { keepRecentTokens: 100 } })),
	});
	try {
		for (const text of ["one", "two", "three"]) {
			await host.request("session.prompt", { text });
			await host.agent("agent_settled");
		}

		const compacted = host.request("session.compact", {});
		assert.equal((await host.agent("compaction_start")).reason, "manual");
		assert.deepEqual(await host.request("session.prompt", { text: "four" }), { disposition: "queued" });
		const held = await host.until((event) => event.type === "state" && event.patch.queue !== undefined);
		assert.deepEqual(held.type === "state" && held.patch.queue, { steering: ["four"], followUp: [] });

		await compacted;
		const pushed = await host.until((event) => event.type === "snapshot");
		assert.ok(pushed.type === "snapshot");
		const summary = pushed.snapshot.entries.find((entry) => entry.type === "compaction");
		assert.ok(summary?.type === "compaction");
		assert.match(summary.summary, /What happened so far\./);
		assert.equal(pushed.snapshot.state.activity.compacting, undefined);

		await host.agent("agent_settled");
		const { entries, state } = await host.request("session.snapshot", {});
		assert.deepEqual(state.queue, { steering: [], followUp: [] });
		const last = entries.at(-1);
		assert.ok(last?.type === "message" && last.message.role === "assistant");
		assert.deepEqual(last.message.content, [{ type: "text", text: "Carrying on." }]);
	} finally {
		await host.stop();
	}
});
