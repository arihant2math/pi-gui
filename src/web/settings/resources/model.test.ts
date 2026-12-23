// The Resources section's model: the groups and their order, the words for a source, a search.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { FolderResources, ResourceInfo } from "../../../protocol/methods.ts";
import { packageName, resourceGroups } from "./model.ts";

const resource = (kind: ResourceInfo["kind"], name: string, more: Partial<ResourceInfo> = {}): ResourceInfo => ({
	kind,
	name,
	path: undefined,
	description: undefined,
	source: { from: "person" },
	...more,
});

const found: FolderResources = {
	resources: [
		resource("extension", "mcp", { source: { from: "builtin", app: "pi" } }),
		resource("skill", "deploy", { description: "Ship the app", source: { from: "project" } }),
		resource("skill", "btw", { source: { from: "package", name: "npm:pi-btw" } }),
		resource("append-system-prompt", "APPEND_SYSTEM.md", { path: "/home/ada/.pi/agent/APPEND_SYSTEM.md" }),
	],
	warnings: [{ kind: "skill", path: "/home/ada/a/SKILL.md", message: "x", shadowedBy: "/home/ada/b/SKILL.md" }],
};

test("groups stand in the section's order, empty ones left out except Context files", () => {
	const groups = resourceGroups(found, "/home/ada", "");
	assert.deepEqual(
		groups.map(({ id, rows }) => [id, rows.map(({ label, source }) => `${label} (${source})`)]),
		[
			["context", []],
			["system", ["~/.pi/agent/APPEND_SYSTEM.md (Yours)"]],
			["skills", ["deploy (This project)", "btw (pi-btw)"]],
			["extensions", ["mcp (Pi)"]],
		],
	);
	assert.deepEqual(groups[2]?.warnings, ["~/a/SKILL.md isn't loaded: ~/b/SKILL.md has the same name."]);
});

test("a search keeps the rows with the words, and nothing else", () => {
	const groups = resourceGroups(found, "/home/ada", " Ship ");
	assert.deepEqual(
		groups.map(({ id, rows, warnings }) => [id, rows.map(({ label }) => label), warnings]),
		[["skills", ["deploy"], []]],
	);
	assert.deepEqual(resourceGroups(found, "/home/ada", "nowhere"), []);
});

test("a package is named as people name it", () => {
	assert.equal(packageName("npm:pi-btw"), "pi-btw");
	assert.equal(packageName("npm:@marckrenn/pi-sub-bar@1.2.0"), "@marckrenn/pi-sub-bar");
	assert.equal(packageName("git:github.com/pasky/chrome-cdp-skill@v1.0.1"), "pasky/chrome-cdp-skill");
	assert.equal(packageName("https://github.com/ada/tools.git"), "ada/tools");
	assert.equal(packageName("../../agent-workspace/pip"), "pip");
});
