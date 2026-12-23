// A setting changed outside the host (the Settings screen, a pi in a terminal) reaches the session it runs.

import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { startHost } from "./harness.ts";

test("queue modes and skill commands follow settings.json when it changes", async () => {
	const host = await startHost({
		prepare: ({ agentDir }) => {
			mkdirSync(join(agentDir, "skills", "deploy"), { recursive: true });
			writeFileSync(
				join(agentDir, "skills", "deploy", "SKILL.md"),
				"---\nname: deploy\ndescription: Ship it\n---\nShip it.",
			);
		},
	});
	try {
		const before = await host.request("session.snapshot", {});
		assert.equal(before.state.autoCompaction, true);
		assert.ok(before.state.commands.some(({ name }) => name === "skill:deploy"));

		writeFileSync(
			join(host.agentDir, "settings.json"),
			JSON.stringify({ compaction: { enabled: false }, enableSkillCommands: false }),
		);
		host.changed("settings");
		await host.until((event) => event.type === "state" && event.patch.autoCompaction === false);
		const after = await host.request("session.snapshot", {});
		assert.ok(!after.state.commands.some(({ name }) => name === "skill:deploy"));
	} finally {
		await host.stop();
	}
});
