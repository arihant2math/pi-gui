// Changing the model: cycling, the models cycling goes through, and saving a default.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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

test("a model edited in models.json is used as it is now, by the session that has it and wherever it is picked", async () => {
	const asked: string[] = [];
	const provider = createServer((request, response) => {
		asked.push(request.url ?? "");
		request.resume();
		const choices = [{ index: 0, delta: { role: "assistant", content: "Hi." }, finish_reason: "stop" }];
		response.writeHead(200, { "content-type": "text/event-stream" });
		response.end(`data: ${JSON.stringify({ id: "1", choices })}\n\ndata: [DONE]\n\n`);
	});
	await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
	const origin = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
	const host = await startHost();
	try {
		const write = (path: string, contextWindow: number, reasoning: boolean) => {
			const models = ["alpha", "beta"].map((id) => ({ id, contextWindow, reasoning }));
			const local = { baseUrl: `${origin}/${path}`, api: "openai-completions", apiKey: "x", models };
			writeFileSync(join(host.agentDir, "models.json"), JSON.stringify({ providers: { local } }));
		};
		const pick = (provider: string, id: string, conversation: "main" | "side" = "main") =>
			host.request("session.setModel", { conversation, provider, id, persist: false });
		const ask = async (conversation: "main" | "side" = "main") => {
			const events = conversation === "main" ? host.events : host.others;
			const settled = () => events.filter((each) => each.type === "agent" && each.event.type === "agent_settled");
			const before = settled().length;
			await host.request("session.prompt", { conversation, text: "Hi" });
			while (settled().length === before) await new Promise((resolve) => setTimeout(resolve, 20));
			return asked.at(-1);
		};

		write("old", 50_000, true);
		await pick("local", "alpha");
		await pick("local", "beta", "side");
		await host.request("session.setThinkingLevel", { level: "high", persist: false });
		const models = [
			{ provider: "faux", id: "faux-1" },
			{ provider: "local", id: "alpha" },
		];
		await host.request("session.setScopedModels", { models });
		assert.equal(await ask(), "/old/chat/completions");

		// Before the side chat writes its answer into the session: a new entry has the stats read again anyway.
		write("old", 55_000, true);
		host.changed("models");
		await host.until((event) => event.type === "state" && event.patch.model?.contextWindow === 55_000);
		const { state } = await host.request("session.snapshot", {});
		assert.equal(state.stats.contextUsage?.contextWindow, 55_000, "the context meter goes by the new window");

		assert.equal(await ask("side"), "/old/chat/completions");

		write("new", 60_000, false);
		host.changed("models");
		await host.until((event) => event.type === "state" && event.patch.model?.contextWindow === 60_000);
		assert.deepEqual(await model(host), ["alpha", "off"], "the level is one the model still has");
		const side = await host.request("session.snapshot", { conversation: "side" });
		assert.equal(side.state.model?.contextWindow, 60_000);
		assert.equal(await ask(), "/new/chat/completions", "the model in use");
		assert.equal(await ask("side"), "/new/chat/completions", "the side chat's own");
		await pick("faux", "faux-1");
		await pick("local", "alpha");
		assert.equal(await ask(), "/new/chat/completions", "picked again");
		await host.request("session.cycleModel", { direction: "forward" });
		await host.request("session.cycleModel", { direction: "forward" });
		assert.equal((await model(host))[0], "alpha");
		assert.equal(await ask(), "/new/chat/completions", "cycled to");
	} finally {
		await host.stop();
		provider.close();
	}
});
