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

test("a model added to models.json while the session is open can be used in it", async () => {
	const host = await startHost();
	try {
		const add = (...ids: string[]) => {
			const local = {
				baseUrl: "http://127.0.0.1:9/v1",
				api: "openai-completions",
				apiKey: "x",
				models: ids.map((id) => ({ id })),
			};
			writeFileSync(join(host.agentDir, "models.json"), JSON.stringify({ providers: { local } }));
		};
		const pick = (id: string, conversation: "main" | "side") =>
			host.request("session.setModel", { conversation, provider: "local", id, persist: false });

		add("alpha");
		await pick("alpha", "main");
		assert.equal((await model(host))[0], "alpha");

		add("alpha", "beta");
		await pick("beta", "side");
		const side = await host.request("session.snapshot", { conversation: "side" });
		assert.equal(side.state.model?.id, "beta");

		add("alpha", "beta", "gamma", "delta");
		const models = ["gamma", "faux-1", "delta"].map((id) => ({ provider: id === "faux-1" ? "faux" : "local", id }));
		await host.request("session.setScopedModels", { models });
		const { state } = await host.request("session.snapshot", {});
		assert.deepEqual(
			state.scopedModels.map(({ id }) => id),
			["gamma", "faux-1", "delta"],
		);
	} finally {
		await host.stop();
	}
});
