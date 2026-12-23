// pi's shared state through the server: settings, key bindings, the model catalog, a sign-in, a folder's resources.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Client, type Harness, start } from "./harness.ts";

let server: Harness;
let page: Client;
before(async () => {
	server = await start((agentDir) => {
		writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ theme: "dark", "pi-codex-fast": { on: true } }));
		writeFileSync(join(agentDir, "keybindings.json"), JSON.stringify({ "app.model.select": ["ctrl+m", "alt+m"] }));
		// A provider of the person's own, at an address nothing listens on: signing in to it reaches nobody.
		const model = { id: "m1", name: "M1", reasoning: false, input: ["text"], contextWindow: 1000, maxTokens: 100 };
		const local = { name: "Local", baseUrl: "http://127.0.0.1:9/v1", api: "openai-completions", models: [model] };
		writeFileSync(
			join(agentDir, "models.json"),
			JSON.stringify({ providers: { local: { ...local, apiKey: "NO_KEY" } } }),
		);
		writeFileSync(join(agentDir, "AGENTS.md"), "Be brief.");
		mkdirSync(join(agentDir, "prompts"));
		writeFileSync(join(agentDir, "prompts", "review.md"), "---\ndescription: Review the change\n---\nReview it.");
	});
	page = await server.connect();
});
after(() => server.close());

test("a setting is written one key at a time and read back, and every page hears of it", async () => {
	const other = await server.connect();
	await page.call("global.setSetting", { key: "compaction.enabled", value: false, scope: "global" });
	await page.call("global.setSetting", { key: "theme", value: null, scope: "global" });
	assert.deepEqual((await other.pushed("global.changed")).data, { what: "settings" });

	const { merged, global, project } = await page.call("global.settings", {});
	assert.deepEqual(global, { "pi-codex-fast": { on: true }, compaction: { enabled: false } });
	assert.deepEqual((merged.compaction as { enabled: boolean }).enabled, false);
	assert.deepEqual(project, {});
	// The file keeps the keys pi does not know: extensions store theirs beside pi's.
	assert.deepEqual(JSON.parse(readFileSync(join(server.agentDir, "settings.json"), "utf8")), global);

	const inProject = { key: "theme", value: "light", scope: "project", cwd: server.workDir } as const;
	await page.call("global.setSetting", inProject);
	assert.equal((await page.call("global.settings", { cwd: server.workDir })).merged.theme, "light");
	other.close();
});

test("the key bindings are pi's defaults under the person's file", async () => {
	const bindings = await page.call("global.keybindings", null);
	assert.deepEqual(bindings["app.model.select"], ["ctrl+m", "alt+m"]);
	assert.deepEqual(bindings["app.thinking.cycle"], ["shift+tab"]);
});

test("models and providers come from pi's catalog without a sign-in", async () => {
	const models = await page.call("global.models", null);
	assert.ok(models.length > 100);
	assert.ok(models.every((model) => model.thinkingLevels.length > 0 && typeof model.cost.input === "number"));
	const providers = await page.call("global.providers", null);
	const anthropic = providers.find((provider) => provider.id === "anthropic");
	assert.deepEqual(anthropic?.methods, ["oauth", "api_key"]);
});

test("a sign-in asks the page for what it needs, stores the answer, and sign-out removes it", async () => {
	const signedIn = async () => (await page.call("global.providers", null)).find(({ id }) => id === "local")?.auth;
	assert.equal(await signedIn(), "environment");

	const { flow } = await page.call("global.login", { provider: "local", method: "api_key" });
	const asked = await page.pushed("global.login", ({ data }) => data.flow === flow && data.event.type === "prompt");
	assert.ok(asked.data.event.type === "prompt" && asked.data.event.request.kind === "input");
	assert.equal(asked.data.event.request.secret, true);
	const response = { kind: "value", value: "a-key-for-nobody" } as const;
	await page.call("global.loginRespond", { flow, id: asked.data.event.request.id, response });
	const done = await page.pushed("global.login", ({ data }) => data.event.type === "done");
	assert.deepEqual(done.data.event, { type: "done" });
	await page.pushed("global.changed", ({ data }) => data.what === "auth");
	assert.equal(await signedIn(), "api_key");
	assert.match(readFileSync(join(server.agentDir, "auth.json"), "utf8"), /a-key-for-nobody/);

	await page.call("global.logout", { provider: "local" });
	assert.equal(await signedIn(), "environment");

	// A sign-in the person gives up ends without an error.
	const again = await page.call("global.login", { provider: "local", method: "api_key" });
	await page.pushed("global.login", ({ data }) => data.flow === again.flow && data.event.type === "prompt");
	await page.call("global.loginCancel", { flow: again.flow });
	const over = await page.pushed("global.login", ({ data }) => data.flow === again.flow && data.event.type === "done");
	assert.deepEqual(over.data.event, { type: "done" });
	assert.equal(await signedIn(), "environment");
});

test("a folder's resources are what pi would load there, with the fixed extensions", async () => {
	const resources = await page.call("global.resources", { cwd: server.workDir });
	const named = (kind: string) => resources.filter((resource) => resource.kind === kind).map(({ name }) => name);
	assert.deepEqual(named("context"), ["AGENTS.md"]);
	assert.deepEqual(named("prompt"), ["review"]);
	assert.equal(resources.find(({ kind }) => kind === "prompt")?.description, "Review the change");
	assert.ok(named("extension").includes("subagents"));
});
