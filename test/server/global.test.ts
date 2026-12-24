// pi's shared state through the server: settings, key bindings, the model catalog, a sign-in, a folder's resources.

import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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

test("a settings.json that is no JSON is reported with what is wrong, and refuses a change with it", async () => {
	const own = join(server.agentDir, "settings.json");
	const projects = join(server.workDir, ".pi", "settings.json");
	const cwd = server.workDir;
	await page.call("global.setSetting", { key: "theme", value: "light", scope: "project", cwd });
	const good = [own, projects].map((file) => [file, readFileSync(file, "utf8")] as const);
	const bad = '{ "steeringMode": "all", }';
	for (const [file] of good) writeFileSync(file, bad);
	try {
		const { global, errors } = await page.call("global.settings", { cwd });
		assert.deepEqual(global, {});
		assert.deepEqual(
			errors.map(({ scope, path }) => [scope, path]),
			[
				["global", own],
				["project", projects],
			],
		);
		for (const { why } of errors) assert.match(why, /JSON at position 25/);
		for (const scope of ["global", "project"] as const)
			await assert.rejects(
				page.call("global.setSetting", { key: "theme", value: "dark", scope, cwd }),
				/Couldn't change the setting\. Pi couldn't read settings\.json: .*JSON at position 25/,
			);
		assert.equal(readFileSync(own, "utf8"), bad);
	} finally {
		for (const [file, text] of good) writeFileSync(file, text);
	}
	assert.deepEqual((await page.call("global.settings", { cwd })).errors, []);
});

test("the key bindings are pi's defaults under the person's file", async () => {
	const { keys, error } = await page.call("global.keybindings", null);
	assert.deepEqual(keys["app.model.select"], ["ctrl+m", "alt+m"]);
	assert.deepEqual(keys["app.thinking.cycle"], ["shift+tab"]);
	assert.equal(error, undefined);
});

test("every page hears of a change to the key bindings' file, whichever way it was saved", async () => {
	const file = join(server.agentDir, "keybindings.json");
	const keys = async () => (await page.call("global.keybindings", null)).keys["app.session.new"];
	const heard = () => page.pushed("global.changed", ({ data }) => data.what === "keybindings");
	const before = await keys();
	writeFileSync(file, JSON.stringify({ "app.session.new": ["alt+y"] }));
	await heard();
	assert.deepEqual(await keys(), ["alt+y"]);
	// As editors save: a new file renamed over the old one.
	writeFileSync(`${file}.new`, JSON.stringify({ "app.session.new": ["alt+u"] }));
	renameSync(`${file}.new`, file);
	await heard();
	assert.deepEqual(await keys(), ["alt+u"]);
	rmSync(file);
	await heard();
	assert.deepEqual(await keys(), before);
});

test("opening the key bindings' file makes it where there is none, and leaves one that is there alone", async () => {
	const opener = process.platform === "darwin" ? "open" : "xdg-open";
	const program = join(server.agentDir, "..", "bin", opener);
	writeFileSync(program, "#!/bin/sh\n");
	chmodSync(program, 0o755);
	const file = join(server.agentDir, "keybindings.json");
	rmSync(file, { force: true });
	await page.call("fs.open", { path: file });
	assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {});

	const own = JSON.stringify({ "app.session.new": ["alt+y"] });
	writeFileSync(file, own);
	await page.call("fs.open", { path: file });
	assert.equal(readFileSync(file, "utf8"), own);

	const other = join(server.agentDir, "other.json");
	await assert.rejects(page.call("fs.open", { path: other }), /doesn't exist/);
	assert.equal(existsSync(other), false);
	rmSync(file);
});

test("a keybindings.json pi can't read is reported with what is wrong, over pi's defaults", async () => {
	const file = join(server.agentDir, "keybindings.json");
	try {
		writeFileSync(file, '{"app.model.select":["alt+m"],}');
		const { keys, error } = await page.call("global.keybindings", null);
		assert.deepEqual(keys["app.model.select"], ["ctrl+l"]);
		assert.match(error ?? "", /^Expected .* JSON at position 30/);
		writeFileSync(file, "[]");
		assert.equal((await page.call("global.keybindings", null)).error, "expected a JSON object");
	} finally {
		rmSync(file);
	}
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

test("a folder's resources are what pi would load there, each with where it comes from", async () => {
	const skill = (description: string) => `---\nname: deploy\ndescription: ${description}\n---\nDeploy it.`;
	mkdirSync(join(server.agentDir, "skills", "deploy"), { recursive: true });
	writeFileSync(join(server.agentDir, "skills", "deploy", "SKILL.md"), skill("Ship the app"));
	writeFileSync(join(server.agentDir, "APPEND_SYSTEM.md"), "Answer in English.");
	writeFileSync(join(server.workDir, "AGENTS.md"), "Run the tests.");
	// A trusted project's own skill of the same name is the one pi loads; the person's is warned of.
	mkdirSync(join(server.workDir, ".pi", "skills", "deploy"), { recursive: true });
	writeFileSync(join(server.workDir, ".pi", "skills", "deploy", "SKILL.md"), skill("Ship it another way"));
	await page.call("global.setTrust", { cwd: server.workDir, trusted: true, parent: false });

	const { resources, warnings } = await page.call("global.resources", { cwd: server.workDir });
	const of = (kind: string) => resources.filter((resource) => resource.kind === kind);
	assert.deepEqual(
		of("context").map(({ path, source }) => [path, source]),
		[
			[join(server.agentDir, "AGENTS.md"), { from: "person" }],
			[join(server.workDir, "AGENTS.md"), { from: "project" }],
		],
	);
	assert.deepEqual(
		of("append-system-prompt").map(({ name, source }) => [name, source]),
		[["APPEND_SYSTEM.md", { from: "person" }]],
	);
	const deploy = of("skill");
	const mine = join(server.workDir, ".pi", "skills", "deploy", "SKILL.md");
	assert.deepEqual(
		deploy.map(({ path, description, source }) => [path, description, source]),
		[[mine, "Ship it another way", { from: "project" }]],
	);
	assert.deepEqual(
		of("prompt").map(({ name, description, source }) => [name, description, source]),
		[["review", "Review the change", { from: "person" }]],
	);
	const subagents = of("extension").find(({ name }) => name === "Subagents");
	assert.deepEqual(subagents?.source, { from: "builtin", app: "pi-gui" });
	assert.deepEqual(
		warnings.filter(({ shadowedBy }) => shadowedBy === mine).map(({ kind, path }) => [kind, path]),
		[["skill", join(server.agentDir, "skills", "deploy", "SKILL.md")]],
	);
});

test("the changelog is whole, and new only above the version pi last showed", async () => {
	const { piVersion } = await page.call("global.info", null);
	const saved = (value: string | null) =>
		page.call("global.setSetting", { key: "lastChangelogVersion", value, scope: "global" });
	// No version saved yet: pi would save its own and show nothing.
	const first = await page.call("global.changelog", null);
	assert.deepEqual([first.unseen, first.recorded], [undefined, false]);
	assert.match(first.markdown, new RegExp(`^## \\[${piVersion.replaceAll(".", "\\.")}\\]`));

	await saved("0.0.1");
	assert.equal((await page.call("global.changelog", null)).unseen, first.markdown);
	await saved(piVersion);
	const seen = await page.call("global.changelog", null);
	assert.deepEqual([seen.unseen, seen.recorded], [undefined, true]);
	await saved(null);
});
