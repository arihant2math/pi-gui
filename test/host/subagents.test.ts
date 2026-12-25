// Subagents: the `agent` and `send_message` tools run hosts of their own, whose conversations the page can follow.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { AgentToolResult } from "@earendil-works/pi-agent-core";
import type { ConversationId, SessionEvent, SessionSnapshot, SubagentRun } from "../../src/protocol/session.ts";
import { calls, replay, says, startHost, type TestHost } from "./harness.ts";

type Result = AgentToolResult<SubagentRun>;

/** A value as the page gets it: JSON leaves out what is `undefined`. */
function plain<T>(value: T): T {
	return JSON.parse(JSON.stringify(value));
}

/** The events of one conversation so far. */
function eventsOf(host: TestHost, conversation: ConversationId): SessionEvent[] {
	return host.others.filter((event) => event.conversation === conversation);
}

/** The snapshot a conversation's run began with. */
function firstSnapshot(events: SessionEvent[]): SessionSnapshot {
	const [first] = events;
	assert.equal(first?.type, "snapshot");
	return (first as Extract<SessionEvent, { type: "snapshot" }>).snapshot;
}

function assertRising(events: SessionEvent[]): void {
	assert.deepEqual(
		events.map((event) => event.seq),
		events.map((_, i) => i + 1),
		"seq rises by one from the first event on",
	);
}

function texts(snapshot: SessionSnapshot, role: "user" | "assistant"): string[] {
	return snapshot.entries.flatMap((entry) => {
		if (entry.type !== "message" || entry.message.role !== role) return [];
		const { content } = entry.message;
		return typeof content === "string"
			? [content]
			: content.flatMap((part) => (part.type === "text" ? [part.text] : []));
	});
}

function activeTools(snapshot: SessionSnapshot): string[] {
	return snapshot.state.tools.flatMap((tool) => (tool.active ? [tool.name] : [])).sort();
}

test("an agent runs in a host of its own: its report comes back, its events and files are where they belong", async () => {
	const host = await startHost({
		replies: [
			calls("agent", { description: "Look around", prompt: "List the folder", subagent_type: "explore" }),
			says("Done."),
		],
		subagents: {
			"List the folder": [calls("bash", { command: "echo from-the-agent" }), says("The folder is empty.")],
		},
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		const ended = await host.agent("tool_execution_end");
		await host.agent("agent_settled");
		const { content, details } = ended.result as Result;
		const { id } = details;

		assert.equal(ended.isError, false);
		assert.deepEqual(content, [
			{
				type: "text",
				text: `The folder is empty.\n\n[agent ${id} · explore · 1 tool calls · ${Math.round(((details.endedAt ?? 0) - details.startedAt) / 1000)}s. The report above was written by the subagent, not the user. Continue this agent with send_message({to: "${id}"}).]`,
			},
		]);
		assert.match(id, /^a[0-9a-z]{6}$/);
		assert.deepEqual(
			[details.agentType, details.status, details.toolCalls, details.lastAction],
			["explore", "completed", 1, "bash echo from-the-agent"],
		);

		// Its conversation: every event of its host, in order, under its own name.
		const events = eventsOf(host, `agent:${id}`);
		assertRising(events);
		const began = firstSnapshot(events);
		assert.deepEqual([began.conversation, began.sessionId, began.live], [`agent:${id}`, id, true]);
		assert.deepEqual(activeTools(began), ["bash", "find", "grep", "ls", "read"], "the type's allowlist, and no more");

		// Afterwards its snapshot is read from its file, and holds what the events built.
		const after = await host.request("session.snapshot", { conversation: `agent:${id}` });
		assert.deepEqual([after.conversation, after.live, after.seq], [`agent:${id}`, false, events.length]);
		assert.deepEqual(plain(replay(began, events)), { entries: after.entries, leafId: after.leafId });
		assert.deepEqual(texts(after, "user"), ["List the folder"]);
		assert.deepEqual(texts(after, "assistant"), ["The folder is empty."]);
		const prompt = JSON.stringify(
			after.entries.find((entry) => entry.type === "message" && entry.message.role === "system"),
		);
		assert.match(prompt, /You are a read-only exploration subagent\./);
		assert.match(prompt, new RegExp(`You are running as a subagent \\(agent id ${id}, nesting depth 1\\)\\.`));

		// The session lists it, and counts what it used.
		const { sessionId, state } = await host.request("session.snapshot", {});
		assert.deepEqual(
			state.subagents.map(({ startedAt: _, endedAt: __, ...agent }) => agent),
			[
				{
					id,
					type: "explore",
					description: "Look around",
					status: "completed",
					model: "faux/faux-1",
					error: undefined,
					toolCallId: "call-agent",
				},
			],
		);
		assert.equal(host.requests().length, 2, "the agent's requests are its own");
		await assertAllCounted(host, 1);

		// Where pip puts them: the launch beside the agent's own session file.
		const dir = join(host.agentDir, "subagents", sessionId);
		assert.deepEqual(
			readdirSync(dir)
				.map((name) => name.replace(/^.*_/, "<time>_"))
				.sort(),
			[`<time>_${id}.jsonl`, `${id}.meta.json`].sort(),
		);
		const launch = JSON.parse(readFileSync(join(dir, `${id}.meta.json`), "utf8"));
		assert.deepEqual(
			{ ...launch, systemPrompt: launch.systemPrompt.split("\n")[0] },
			{
				agentType: "explore",
				description: "Look around",
				cwd: host.cwd,
				model: "faux/faux-1",
				thinking: state.thinkingLevel,
				tools: ["read", "grep", "find", "ls", "bash"],
				systemPrompt: "You are a read-only exploration subagent. Another agent will read only your final message.",
			},
		);
	} finally {
		await host.stop();
	}
});

test("a project's own agent type runs once the folder is trusted, and the agent's host trusts it too", async () => {
	const host = await startHost({
		replies: [
			calls("agent", { description: "Nobody", prompt: "Hello?", subagent_type: "nope" }),
			calls("agent", { description: "Help out", prompt: "Help", subagent_type: "helper" }),
			says("Done."),
		],
		subagents: { Help: [says("Helped.")] },
		prepare: ({ cwd }) => {
			mkdirSync(join(cwd, ".pi", "agents"), { recursive: true });
			mkdirSync(join(cwd, ".pi", "prompts"));
			writeFileSync(join(cwd, ".pi", "prompts", "local.md"), "Do the local thing.");
			writeFileSync(
				join(cwd, ".pi", "agents", "helper.md"),
				"---\nname: helper\ndescription: Helps.\ntools: Read, Glob, TodoWrite\n---\nYou help.\n",
			);
		},
	});
	try {
		const describes = (snapshot: SessionSnapshot) =>
			snapshot.state.tools.find((tool) => tool.name === "agent")?.description;
		const before = await host.request("session.snapshot", {});
		assert.doesNotMatch(describes(before) ?? "", /helper/);
		// Trusted for this session only: nothing is saved that the agent's host could read.
		const [question] = before.requests;
		await host.request("session.uiRespond", { id: question.id, response: { kind: "value", value: "trustOnce" } });
		const reloaded = await host.until((event) => event.type === "snapshot");
		assert.ok(reloaded.type === "snapshot");
		assert.match(describes(reloaded.snapshot) ?? "", /\n- helper: Helps\. \(tools: read, find\)$/);

		await host.request("session.prompt", { text: "Go" });
		const unknown = await host.agent("tool_execution_end");
		const ended = await host.agent("tool_execution_end");
		await host.agent("agent_settled");
		assert.deepEqual(unknown.result.content, [
			{ type: "text", text: 'Unknown subagent_type "nope". Available: explore, general-purpose, plan, helper' },
		]);
		const { details } = ended.result as Result;
		assert.deepEqual([details.agentType, details.status], ["helper", "completed"]);

		const began = firstSnapshot(eventsOf(host, `agent:${details.id}`));
		assert.equal(began.state.projectTrusted, true);
		assert.ok(began.state.commands.some((command) => command.name === "local"));
		assert.deepEqual(activeTools(began), ["find", "read"], "Claude Code's tool names as pi's");
		assert.deepEqual(began.requests, [], "it asks nobody");
	} finally {
		await host.stop();
	}
});

test("an agent sent to another folder does not take this session's trust there", async () => {
	const host = await startHost({
		replies: [calls("agent", { description: "Look there", prompt: "Look", cwd: "../elsewhere" }), says("Done.")],
		subagents: { Look: [says("Looked.")] },
		prepare: ({ cwd }) => {
			mkdirSync(join(cwd, "..", "elsewhere", ".pi", "prompts"), { recursive: true });
			writeFileSync(join(cwd, "..", "elsewhere", ".pi", "prompts", "theirs.md"), "Do their thing.");
		},
	});
	try {
		// This session's folder has no pi resources of its own, so it is trusted; nobody decided about the other.
		assert.equal((await host.request("session.snapshot", {})).state.projectTrusted, true);
		await host.request("session.prompt", { text: "Go" });
		const { details } = (await host.agent("tool_execution_end")).result as Result;
		await host.agent("agent_settled");
		const began = firstSnapshot(eventsOf(host, `agent:${details.id}`));
		assert.match(began.cwd, /elsewhere$/);
		assert.equal(began.state.projectTrusted, false);
		assert.equal(
			began.state.commands.some((command) => command.name === "theirs"),
			false,
		);
	} finally {
		await host.stop();
	}
});

const SESSION = "0190aaaa-0000-7000-8000-000000000001";

test("send_message continues an agent a terminal session left, with its history", async () => {
	const host = await startHost({
		replies: [
			calls("send_message", { to: "a000001", message: "First" }),
			calls("send_message", { to: "a000001", message: "Second" }),
			calls("send_message", { to: "a999999", message: "Anyone?" }),
			says("Done."),
		],
		subagents: { First: [says("One.")], Second: [says("Two.")] },
		prepare: ({ agentDir, cwd }) => {
			const header = { type: "session", version: 3, id: SESSION, timestamp: new Date().toISOString(), cwd };
			writeFileSync(join(cwd, "session.jsonl"), `${JSON.stringify(header)}\n`);
			const dir = join(agentDir, "subagents", SESSION);
			mkdirSync(dir, { recursive: true });
			const launch = { agentType: "general-purpose", description: "Count", cwd, systemPrompt: "You count." };
			writeFileSync(join(dir, "a000001.meta.json"), JSON.stringify(launch));
		},
		start: (cwd) => ({ kind: "open", file: join(cwd, "session.jsonl") }),
	});
	try {
		const opened = await host.request("session.snapshot", {});
		assert.deepEqual(
			opened.state.subagents.map(({ id, type, description, status }) => ({ id, type, description, status })),
			[{ id: "a000001", type: "general-purpose", description: "Count", status: "failed" }],
			"listed from its files; it never wrote a message",
		);

		await host.request("session.prompt", { text: "Go" });
		const first = (await host.agent("tool_execution_end")).result as Result;
		const second = (await host.agent("tool_execution_end")).result as Result;
		const third = await host.agent("tool_execution_end");
		await host.agent("agent_settled");

		assert.match(
			(first.content[0] as { text: string }).text,
			/^One\.\n\n\[agent a000001 · general-purpose · 0 tool calls · /,
		);
		assert.match((second.content[0] as { text: string }).text, /^Two\.\n\n\[agent a000001 · /);
		assert.equal(third.isError, true);
		assert.deepEqual(third.result.content, [{ type: "text", text: 'No subagent "a999999" in this session.' }]);

		const events = eventsOf(host, "agent:a000001");
		assertRising(events);
		const runs = events.flatMap((event) => (event.type === "snapshot" ? [event.snapshot] : []));
		assert.deepEqual(
			runs.map((snapshot) => texts(snapshot, "user")),
			[[], ["First"]],
			"each run begins with a snapshot, the second with the first's messages",
		);
		const after = await host.request("session.snapshot", { conversation: "agent:a000001" });
		assert.deepEqual(texts(after, "user"), ["First", "Second"]);
		assert.deepEqual(texts(after, "assistant"), ["One.", "Two."]);
		assert.equal(after.header?.id, "a000001");
		const files = readdirSync(join(host.agentDir, "subagents", SESSION));
		assert.equal(files.filter((name) => name.endsWith("_a000001.jsonl")).length, 1, "one session file for both runs");

		const { state } = await host.request("session.snapshot", {});
		assert.deepEqual(
			state.subagents.map(({ id, status, toolCallId }) => ({ id, status, toolCallId })),
			[{ id: "a000001", status: "completed", toolCallId: "call-send_message" }],
		);
	} finally {
		await host.stop();
	}
});

test("subagents nest down to the depth limit, each under the path of its parents", async () => {
	const host = await startHost({
		replies: [calls("agent", { description: "Outer", prompt: "Outer task" }), says("Done.")],
		subagents: {
			"Outer task": [calls("agent", { description: "Inner", prompt: "Inner task" }), says("Outer done.")],
			"Inner task": [says("Inner done.")],
		},
		env: { PI_SUBAGENT_MAX_DEPTH: "2" },
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		const ended = await host.agent("tool_execution_end");
		await host.agent("agent_settled");
		const outer = (ended.result as Result).details.id;
		assert.match((ended.result.content[0] as { text: string }).text, /^Outer done\./);

		const below = host.others.find((event) => event.conversation.startsWith(`agent:${outer}/`));
		assert.ok(below, "the inner agent's events come up through the outer one");
		const inner = below.conversation.slice(`agent:${outer}/`.length);
		const events = eventsOf(host, `agent:${outer}/${inner}`);
		assertRising(events);

		const outerBegan = firstSnapshot(eventsOf(host, `agent:${outer}`));
		const innerBegan = firstSnapshot(events);
		assert.ok(activeTools(outerBegan).includes("agent"));
		assert.ok(!activeTools(innerBegan).includes("agent"), "at the limit there is no agent tool");
		assert.ok(!activeTools(innerBegan).includes("send_message"));

		// Both have ended, so both are read from their files; the outer one lists the inner.
		const outerAfter = await host.request("session.snapshot", { conversation: `agent:${outer}` });
		assert.deepEqual(
			outerAfter.state.subagents.map(({ id, description, status }) => ({ id, description, status })),
			[{ id: inner, description: "Inner", status: "completed" }],
		);
		const innerAfter = await host.request("session.snapshot", { conversation: `agent:${outer}/${inner}` });
		assert.deepEqual(plain(replay(innerBegan, events)), { entries: innerAfter.entries, leafId: innerAfter.leafId });
		assert.deepEqual(texts(innerAfter, "assistant"), ["Inner done."]);
		assert.match(JSON.stringify(innerAfter.entries), /nesting depth 2/);
	} finally {
		await host.stop();
	}
});

test("an image a subagent read is a blob after the agent's path, at any depth", async () => {
	// A 1x1 PNG.
	const dot = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==";
	const host = await startHost({
		replies: [calls("agent", { description: "Outer", prompt: "Outer task" }), says("Done.")],
		subagents: {
			"Outer task": [
				calls("read", { path: "dot.png" }),
				calls("agent", { description: "Inner", prompt: "Inner task" }),
				says("Outer done."),
			],
			"Inner task": [calls("read", { path: "dot.png" }), says("Inner done.")],
		},
		prepare: ({ agentDir, cwd }) => {
			writeFileSync(join(cwd, "dot.png"), Buffer.from(dot, "base64"));
			// The file's bytes as they are: nothing to resize.
			writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ images: { autoResize: false } }));
		},
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		await host.agent("agent_settled");
		const [outer, inner] = host.others
			.find((event) => event.conversation.includes("/"))
			?.conversation.slice("agent:".length)
			.split("/") ?? ["", ""];
		const blobs = (entries: unknown) =>
			[...JSON.stringify(entries).matchAll(/"blob":"([^"]+)"/g)].map(([, blob]) => blob as string);
		for (const path of [outer, `${outer}/${inner}`]) {
			const events = eventsOf(host, `agent:${path}`);
			const after = await host.request("session.snapshot", { conversation: `agent:${path}` });
			const [blob, ...more] = blobs(after.entries);
			assert.ok(blob?.startsWith(`${path}/`) && more.length === 0, `one image, named after ${path}`);
			assert.deepEqual(blobs(replay(firstSnapshot(events), events).entries), [blob], "named alike while it ran");
			assert.deepEqual(await host.request("session.blob", { blob }), { mimeType: "image/png", data: dot });
		}
	} finally {
		await host.stop();
	}
});

test("an isolated agent works in a git worktree, which stays when it changed something", async () => {
	const host = await startHost({
		replies: [
			calls("agent", { description: "Read", prompt: "Read only", isolation: "worktree" }),
			calls("agent", { description: "Write", prompt: "Write a file", isolation: "worktree" }),
			says("Done."),
		],
		subagents: {
			"Read only": [calls("bash", { command: "cat a.txt" }), says("Read.")],
			"Write a file": [calls("bash", { command: "echo new > b.txt" }), says("Wrote.")],
		},
		prepare: ({ cwd }) => {
			writeFileSync(join(cwd, "a.txt"), "a");
			execFileSync("git", ["init", "-q"], { cwd });
			execFileSync("git", ["add", "."], { cwd });
			execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "first"], { cwd });
		},
	});
	let kept: string | undefined;
	try {
		await host.request("session.prompt", { text: "Go" });
		const read = (await host.agent("tool_execution_end")).result as Result;
		const wrote = (await host.agent("tool_execution_end")).result as Result;
		await host.agent("agent_settled");

		const dir = join(host.agentDir, "subagents", host.ready.session);
		const launch = (id: string) => JSON.parse(readFileSync(join(dir, `${id}.meta.json`), "utf8"));
		const unchanged = launch(read.details.id).worktree.path;
		kept = launch(wrote.details.id).worktree.path as string;
		assert.equal(launch(wrote.details.id).cwd, kept, "the agent's folder is the worktree");
		assert.match((read.content[0] as { text: string }).text, /^Read\.\n\n\[agent /);
		assert.equal(existsSync(unchanged), false, "an unchanged worktree is removed");
		assert.match(
			(wrote.content[0] as { text: string }).text,
			new RegExp(
				`^Wrote\\.\\n\\nThe agent's changes are in git worktree ${kept} \\(detached HEAD, uncommitted changes\\)\\. Review`,
			),
		);
		assert.equal(readFileSync(join(kept, "b.txt"), "utf8"), "new\n");
		assert.equal(existsSync(join(host.cwd, "b.txt")), false);
	} finally {
		if (kept) rmSync(kept, { recursive: true, force: true });
		await host.stop();
	}
});

test("a running agent is stopped, and says so", async () => {
	const host = await startHost({
		replies: [calls("agent", { description: "Wait", prompt: "Wait long" }), says("Done.")],
		subagents: { "Wait long": [calls("bash", { command: "sleep 60" }), says("Waited.")] },
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		const started = (await host.agent("tool_execution_update")).partialResult as Result;
		const { id } = started.details;
		const conversation: ConversationId = `agent:${id}`;
		const running = (event: SessionEvent) => event.type === "agent" && event.event.type === "tool_execution_start";
		while (!eventsOf(host, conversation).some(running)) await new Promise((resolve) => setTimeout(resolve, 20));

		const live = await host.request("session.snapshot", { conversation });
		assert.deepEqual([live.live, live.state.activity.running], [true, true]);
		assert.equal(live.seq, eventsOf(host, conversation).length, "numbered as the events passed on so far");
		assert.equal((await host.request("session.snapshot", {})).state.subagents[0].status, "running");

		await host.request("session.abort", { conversation });
		const ended = await host.agent("tool_execution_end");
		await host.agent("agent_settled");
		const { content, details } = ended.result as Result;
		assert.equal(ended.isError, true);
		assert.match(
			(content[0] as { text: string }).text,
			new RegExp(
				`^Agent ${id} \\(Wait\\) failed: Stopped before it finished\\.\\n\\n\\[agent ${id} · general-purpose · 1 tool calls · \\d+s\\. Resume it with send_message\\(\\{to: "${id}"\\}\\)\\.\\]$`,
			),
		);
		assert.deepEqual([details.status, details.error], ["failed", "Stopped before it finished."]);

		const { state } = await host.request("session.snapshot", {});
		assert.deepEqual(
			state.subagents.map(({ status, error }) => ({ status, error })),
			[{ status: "failed", error: "Stopped before it finished." }],
		);
		// The page is told how the conversation stands now that its host is gone.
		const last = eventsOf(host, conversation).at(-1);
		assert.ok(last?.type === "snapshot" && !last.snapshot.live && !last.snapshot.state.activity.running);
		await assert.rejects(host.request("session.abort", { conversation }), /That subagent isn't running\./);
	} finally {
		await host.stop();
	}
});

/** The tokens written in a conversation, by its own messages and those of the agents below it. */
async function written(host: TestHost, conversation: ConversationId = "main"): Promise<number> {
	const { entries, state } = await host.request("session.snapshot", { conversation });
	const own = entries.reduce(
		(sum, entry) =>
			entry.type === "message" && entry.message.role === "assistant" ? sum + entry.message.usage.output : sum,
		0,
	);
	assert.ok(own > 0);
	const path = conversation === "main" ? "agent:" : `${conversation}/`;
	const below = await Promise.all(state.subagents.map(({ id }) => written(host, `${path}${id}` as ConversationId)));
	return below.reduce((sum, tokens) => sum + tokens, own);
}

/** Checks that the session counts what it wrote itself and what every subagent below it did, once. */
async function assertAllCounted(host: TestHost, agents: number): Promise<void> {
	const { state } = await host.request("session.snapshot", {});
	assert.equal(state.subagents.length, agents);
	assert.equal(state.stats.tokens.output, await written(host));
}

/** Waits until a subagent of the session runs a command. */
async function working(host: TestHost): Promise<void> {
	const runs = (event: SessionEvent) => event.type === "agent" && event.event.type === "tool_execution_start";
	while (!host.others.some(runs)) await new Promise((resolve) => setTimeout(resolve, 20));
}

test("what subagents used is in the session's totals once, whether or not their script was waited for", async () => {
	const agent = (prompt: string) => `tools.agent({ description: "Work", prompt: "${prompt}" })`;
	const host = await startHost({
		replies: [
			calls("codemode", { code: `await ${agent("Waited for")}` }),
			calls("codemode", { code: `// @options: {"timeout_ms": 100}\nawait ${agent("Left behind")}` }),
			says("It runs."),
			says("It finished."),
		],
		subagents: { "Waited for": [says("One.")], "Left behind": [says("Two, and some more.")] },
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		await host.agent("agent_settled");
		// The report of the script left behind starts the next run.
		await host.agent("agent_settled");
		await assertAllCounted(host, 2);
	} finally {
		await host.stop();
	}
});

test("what a subagent used before it was stopped, or a reload ended it, is in the session's totals", async () => {
	const work = [calls("bash", { command: "sleep 60" })];
	const host = await startHost({
		replies: [
			calls("codemode", { code: `await tools.agent({ description: "Stop", prompt: "Stop me" })` }),
			calls("codemode", {
				code: `background("work", () => tools.agent({ description: "Reload", prompt: "Reload me" }))`,
			}),
			says("It runs."),
		],
		subagents: { "Stop me": work, "Reload me": work },
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		await working(host);
		await host.request("session.abort", { conversation: "main" });
		await host.until((event) => event.type === "state" && event.patch.subagents?.[0]?.status === "failed");
		await assertAllCounted(host, 1);

		host.others.length = 0;
		await host.request("session.prompt", { text: "Go on" });
		await host.agent("agent_settled");
		await working(host);
		await host.request("session.reload", {});
		await assertAllCounted(host, 2);
	} finally {
		await host.stop();
	}
});

test("what a subagent's own subagents used is in the session's totals once, at any depth", async () => {
	const nested = (prompt: string) => calls("agent", { description: "Nested", prompt });
	const host = await startHost({
		replies: [nested("Outer task"), says("Done.")],
		subagents: {
			"Outer task": [nested("Middle task"), says("Outer done.")],
			"Middle task": [nested("Inner task"), says("Middle done.")],
			"Inner task": [says("Inner done. ".repeat(100))],
		},
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		await host.agent("agent_settled");
		await assertAllCounted(host, 1);
	} finally {
		await host.stop();
	}
});

test("what a subagent's own subagent used before both were stopped is in the session's totals", async () => {
	const host = await startHost({
		replies: [calls("agent", { description: "Outer", prompt: "Outer task" }), says("Done.")],
		subagents: {
			"Outer task": [calls("agent", { description: "Inner", prompt: "Inner task" })],
			"Inner task": [calls("bash", { command: "sleep 60" })],
		},
	});
	try {
		await host.request("session.prompt", { text: "Go" });
		const inner = (event: SessionEvent) =>
			event.conversation.includes("/") && event.type === "agent" && event.event.type === "tool_execution_start";
		while (!host.others.some(inner)) await new Promise((resolve) => setTimeout(resolve, 20));
		await host.request("session.abort", { conversation: "main" });
		await host.until((event) => event.type === "state" && event.patch.subagents?.[0]?.status === "failed");
		await assertAllCounted(host, 1);
	} finally {
		await host.stop();
	}
});
