import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { readFiles, readPatch, readStack } from "./changes.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "pi-gui-git-")));
after(() => rmSync(root, { recursive: true, force: true }));

const git = (...args: string[]) =>
	execFileSync("git", ["-c", "user.name=Ann", "-c", "user.email=ann@example.com", ...args], { cwd: root });
const write = (path: string, text: string) => writeFileSync(join(root, path), text);
/** A file long enough for git to know it again under another name. */
const sum = (first: string, last: string) => `${first}\nfor (const value of values) {\n\ttotal += value;\n}\n${last}\n`;

test("a branch's stack, a range's files and a file's patch", async () => {
	assert.deepEqual(await readStack(root), { kind: "none" });

	git("init", "--quiet", "--initial-branch=main");
	write("sum.ts", sum("let total = 0;", "return total;"));
	git("add", ".");
	git("commit", "--quiet", "-m", "Start");
	git("switch", "--quiet", "-c", "feature");
	write("sum.ts", sum("let total = 1;", "return total;"));
	git("commit", "--quiet", "-am", "Count from one");
	git("mv", "sum.ts", "total.ts");
	git("commit", "--quiet", "-m", "Rename");
	write("total.ts", sum("let total = 1;", "return total + 1;"));
	mkdirSync(join(root, "notes"));
	write("notes/todo.md", "one\ntwo");

	const read = await readStack(join(root, "notes"));
	assert.equal(read.kind, "repository");
	const { stack } = read as Extract<typeof read, { kind: "repository" }>;
	assert.deepEqual(
		[stack.root, stack.branch, stack.base?.name, stack.cut],
		[root, "feature", "main", false],
		"read from a folder inside it",
	);
	assert.deepEqual(
		stack.revisions.map(({ kind, title, author }) => [kind, title, author]),
		[
			["working", "", ""],
			["commit", "Rename", "Ann"],
			["commit", "Count from one", "Ann"],
		],
	);
	const [working, rename, count] = stack.revisions.map((revision) => revision.revision) as [string, string, string];

	assert.deepEqual(await readFiles(root, { from: working, to: working }, undefined), {
		files: [
			{ path: "notes/todo.md", status: "added", additions: 2, deletions: 0, binary: false },
			{ path: "total.ts", status: "modified", additions: 1, deletions: 1, binary: false },
		],
		folders: [],
		cut: false,
	});
	const all = await readFiles(root, { from: count, to: working }, undefined);
	assert.deepEqual(
		all.files.map(({ path, previous, status }) => [path, previous, status]),
		[
			["notes/todo.md", undefined, "added"],
			["total.ts", "sum.ts", "renamed"],
		],
		"the branch's commits and the working copy together",
	);

	const untracked = await readPatch(root, { from: working, to: working }, { path: "notes/todo.md" }, false);
	assert.match(untracked.text, /^\+one\n\+two\n\\ No newline at end of file$/m);
	const renamed = await readPatch(root, { from: count, to: rename }, { path: "total.ts", previous: "sum.ts" }, false);
	assert.match(renamed.text, /rename from sum\.ts\n[\s\S]*-let total = 0;\n\+let total = 1;/);

	await assert.rejects(
		readFiles(root, { from: "--output=/tmp/x", to: working }, undefined),
		/isn't part of the repository's revisions/,
	);
});
