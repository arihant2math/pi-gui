import assert from "node:assert/strict";
import { test } from "node:test";
import type { CommandInfo } from "../../../protocol/session.ts";
import type { SlashCommand } from "./slash-commands.ts";
import { argumentQuery, commandItems, fileItem } from "./suggestion-items.ts";

const builtIn: SlashCommand[] = [
	{ name: "compact", description: "Compact the context", argumentHint: "[instructions]", run: () => {} },
	{ name: "model", description: "Choose a model", run: () => {} },
];
const session: CommandInfo[] = [
	{ name: "model", description: "hidden", kind: "extension", argumentHint: undefined, source: "user" },
	{ name: "skill:commit", description: "Commit", kind: "skill", argumentHint: undefined, source: "user" },
];

test("a path is written after @, quoted when it has spaces; a folder goes on into its entries", () => {
	assert.equal(fileItem({ path: "src/app.ts", folder: false }).insert, "@src/app.ts");
	assert.deepEqual(
		{ ...fileItem({ path: "src/web", folder: true }), key: undefined },
		{
			key: undefined,
			kind: "folder",
			label: "web",
			hint: "src",
			insert: "@src/web/",
			typed: undefined,
			goesOn: true,
		},
	);
	assert.equal(fileItem({ path: "my notes/a b.md", folder: false }).insert, '@"my notes/a b.md"');
	assert.equal(fileItem({ path: "my notes", folder: true }).goesOn, false);
});

test("commands are found fuzzily, built-in ones first, a session's hidden by a built-in of its name", () => {
	assert.deepEqual(
		commandItems("", builtIn, session).map((item) => item.label),
		["/compact", "/model", "/skill:commit"],
	);
	assert.deepEqual(
		commandItems("cmt", builtIn, session).map((item) => item.label),
		["/compact", "/skill:commit"],
	);
	assert.equal(commandItems("comp", builtIn, session)[0]?.hint, "[instructions] · Compact the context");
	assert.deepEqual(commandItems("zz", builtIn, session), []);
});

test("a space after the name starts the argument", () => {
	assert.equal(argumentQuery("mod"), undefined);
	assert.deepEqual(argumentQuery("model "), { name: "model", prefix: "" });
	assert.deepEqual(argumentQuery("model open ai"), { name: "model", prefix: "open ai" });
});
