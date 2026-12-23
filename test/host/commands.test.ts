// What pi's `/reload` and `/debug` do in a host: a reload is refused during a run in pi's own words, and the debug
// log holds the session's messages.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { says, startHost } from "./harness.ts";

test("reload waits for the run to end, and the debug log holds the messages", async () => {
	const host = await startHost({
		replies: [says("A slow answer, a word at a time, so the run lasts."), says("Two.")],
		tokensPerSecond: 20,
	});
	try {
		await host.request("session.prompt", { text: "Hi" });
		await host.agent("message_update");
		await assert.rejects(
			host.request("session.reload", {}),
			/Wait for the current response to finish before reloading\./,
		);
		await host.agent("agent_settled");
		assert.equal(await host.request("session.reload", {}), null);

		const { path } = await host.request("session.debugLog", {});
		assert.equal(path, join(host.agentDir, "pi-debug.log"));
		const log = readFileSync(path, "utf8");
		const messages = log
			.slice(log.indexOf("=== Agent messages (JSONL) ==="))
			.split("\n")
			.slice(1)
			.filter(Boolean)
			.map((line) => JSON.parse(line).role);
		assert.deepEqual(
			messages.filter((role) => role !== "system"),
			["user", "assistant"],
		);
		assert.equal(typeof (await host.request("session.cacheWarming", {})).mode, "string");
	} finally {
		await host.stop();
	}
});
