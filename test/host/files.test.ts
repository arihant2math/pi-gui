// What the host writes and watches outside the session's own file: exports, the folder's git branch, a folder that is
// gone, and an imported session's copy.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { says, startHost } from "./harness.ts";

test("an export answers where it wrote: pi's own name in the session's folder, or the path given", async () => {
	const host = await startHost({ replies: [says("Hello.")] });
	try {
		await host.request("session.prompt", { text: "Hi" });
		await host.agent("agent_settled");
		const cwd = realpathSync(host.cwd);

		const html = await host.request("session.export", { format: "html" });
		assert.equal(dirname(html.path), cwd);
		assert.match(basename(html.path), /^pi-session-.*\.html$/);
		assert.ok(existsSync(html.path));

		const jsonl = await host.request("session.export", { format: "jsonl", path: "out/copy.jsonl" });
		assert.equal(jsonl.path, join(cwd, "out", "copy.jsonl"));
		assert.ok(existsSync(jsonl.path));

		const home = await host.request("session.export", { format: "html", path: "~/copy.html" });
		assert.equal(home.path, join(dirname(host.cwd), "copy.html"), "the harness makes the folder's parent the home");
		assert.ok(existsSync(home.path));
	} finally {
		await host.stop();
	}
});

test("a session imported into another folder names that folder in its file from then on, and is else as it was", async () => {
	const timestamp = new Date().toISOString();
	const at = (cwd: string) => join(cwd, "session.jsonl");
	const header = { type: "session", version: 3, id: "from-elsewhere", timestamp, cwd: "/nope/folder" };
	const entry = { type: "session_info", id: "e1", parentId: null, timestamp, name: "Größe" };
	const content = (cwd: string) => `${JSON.stringify({ ...header, cwd })}\n${JSON.stringify(entry)}\n`;
	const host = await startHost({
		prepare: ({ cwd }) => writeFileSync(at(cwd), content(header.cwd)),
		start: (cwd) => ({ kind: "import", path: at(cwd), cwd }),
	});
	try {
		assert.equal(host.ready.session, header.id);
		assert.equal((await host.request("session.snapshot", {})).cwd, host.cwd);
		assert.ok(readFileSync(host.ready.file as string, "utf8").startsWith(content(host.cwd)));
		assert.equal(readFileSync(at(host.cwd), "utf8"), content(header.cwd), "the file imported stays as it was");
		const left = readdirSync(join(dirname(host.cwd), "tmp")).filter((name) => name.startsWith("pi-gui-import-"));
		assert.deepEqual(left, []);
	} finally {
		await host.stop();
	}
});

test("a field of the state that loses its value is named, since JSON would drop it", async () => {
	const host = await startHost({
		prepare: ({ cwd }) => {
			mkdirSync(join(cwd, ".git"));
			writeFileSync(join(cwd, ".git", "HEAD"), "ref: refs/heads/main\n");
		},
	});
	try {
		assert.equal((await host.request("session.snapshot", {})).state.gitBranch, "main");
		rmSync(join(host.cwd, ".git", "HEAD"));
		const event = await host.until((each) => each.type === "state" && each.cleared.includes("gitBranch"));
		assert.deepEqual(JSON.parse(JSON.stringify(event)), { ...event, patch: {} });
		assert.equal((await host.request("session.snapshot", {})).state.gitBranch, undefined);
	} finally {
		await host.stop();
	}
});

test("a session whose folder is gone says so before anything runs, and is still listed under that folder", async () => {
	const timestamp = new Date().toISOString();
	const at = (cwd: string) => join(cwd, "session.jsonl");
	const host = await startHost({
		prepare: ({ cwd }) => {
			const header = { type: "session", version: 3, id: "old", timestamp, cwd: join(cwd, "old-shop") };
			writeFileSync(at(cwd), `${JSON.stringify(header)}\n`);
		},
		start: (cwd) => ({ kind: "open", file: at(cwd) }),
	});
	try {
		const gone = join(host.cwd, "old-shop");
		const { cwd, state } = await host.request("session.snapshot", {});
		assert.equal(cwd, realpathSync(host.cwd));
		assert.equal(state.diagnostics[0]?.level, "error");
		assert.ok(state.diagnostics[0].message.includes(`${gone}. The agent works in ${cwd} instead`));
		assert.equal(host.summaries.find((each) => each.cwd !== undefined)?.cwd, gone);
	} finally {
		await host.stop();
	}
});
