// Changing the model: cycling, the models cycling goes through, and saving a default.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { startHost, type TestHost } from "./harness.ts";

async function model(host: TestHost): Promise<(string | undefined)[]> {
	const { state } = await host.request("session.snapshot", {});
	return [state.model?.id, state.thinkingLevel];
}

test("cycling goes through every model, and a model saved as the default is written to pi's settings", async () => {
	const host = await startHost();
	try {
		assert.deepEqual(await model(host), ["faux-1", "medium"]);
		assert.deepEqual(await host.request("session.cycleModel", { direction: "forward" }), {
			changed: true,
			scoped: false,
		});
		const { state } = await host.request("session.snapshot", {});
		assert.deepEqual([state.model?.id, state.model?.reasoning, state.thinkingLevels], ["faux-2", false, ["off"]]);
		// pi keeps the level a model without thinking brought it down to, when no default is saved.
		await host.request("session.cycleModel", { direction: "backward" });
		assert.deepEqual(await model(host), ["faux-1", "off"]);

		await host.request("session.setModel", { provider: "faux", id: "faux-2", persist: false });
		assert.deepEqual(host.changes, [], "a model for this session only changes no setting");
		await host.request("session.setModel", { provider: "faux", id: "faux-1", persist: true });
		await host.request("session.setThinkingLevel", { level: "high", persist: true });
		assert.deepEqual(await model(host), ["faux-1", "high"]);
		assert.deepEqual(host.changes, ["settings", "settings"]);
		const saved = JSON.parse(readFileSync(join(host.agentDir, "settings.json"), "utf8"));
		assert.deepEqual(
			[saved.defaultProvider, saved.defaultModel, saved.defaultThinkingLevel],
			["faux", "faux-1", "high"],
		);
		await assert.rejects(
			host.request("session.setModel", { provider: "faux", id: "faux-3", persist: false }),
			/no model faux\/faux-3/,
		);
	} finally {
		await host.stop();
	}
});

test("the models chosen for cycling take in a saved default, and keep the thinking level pinned for them", async () => {
	const host = await startHost({
		prepare: ({ agentDir }) =>
			writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ enabledModels: ["faux/faux-1:high"] })),
	});
	try {
		const scope = async () => (await host.request("session.snapshot", {})).state.scopedModels.map(({ id }) => id);
		assert.deepEqual(await scope(), ["faux-1"]);
		assert.deepEqual(await host.request("session.cycleModel", { direction: "forward" }), {
			changed: false,
			scoped: true,
		});

		// pi adds a model saved as the default to the chosen ones, in the session and in the setting.
		await host.request("session.setModel", { provider: "faux", id: "faux-2", persist: true });
		assert.deepEqual(await scope(), ["faux-1", "faux-2"]);
		const saved = JSON.parse(readFileSync(join(host.agentDir, "settings.json"), "utf8"));
		assert.deepEqual(saved.enabledModels, ["faux/faux-1:high", "faux/faux-2"]);

		const reversed = [
			{ provider: "faux", id: "faux-2" },
			{ provider: "faux", id: "faux-1" },
		];
		await host.request("session.setScopedModels", { models: reversed });
		assert.deepEqual(await scope(), ["faux-2", "faux-1"]);
		assert.deepEqual(await model(host), ["faux-2", "off"]);
		await host.request("session.cycleModel", { direction: "forward" });
		assert.deepEqual(await model(host), ["faux-1", "high"]);
	} finally {
		await host.stop();
	}
});
