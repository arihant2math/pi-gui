import assert from "node:assert/strict";
import { test } from "node:test";
import type { Activity, CommandInfo } from "../../../protocol/session.ts";
import { restingState } from "../model/testing.ts";
import { sendingOf, stoppingOf } from "./sending.ts";
import { defineSlashCommand } from "./slash-commands.ts";

const idle = restingState().activity;
const running: Activity = { ...idle, running: true };
const compacting: Activity = { ...idle, compacting: "manual" };
const deploy: CommandInfo = {
	name: "deploy",
	description: undefined,
	kind: "extension",
	argumentHint: undefined,
	source: "user",
};
const compact = defineSlashCommand({ name: "sending-test", description: "", run: () => {} });

test("a message is a plain prompt while idle, and steers or queues while a run goes on", () => {
	assert.deepEqual(sendingOf("hi", false, "followUp", idle, []), { kind: "prompt", behavior: undefined });
	assert.deepEqual(sendingOf("hi", false, "steer", running, []), { kind: "prompt", behavior: "steer" });
	assert.deepEqual(sendingOf("hi", false, "followUp", running, []), { kind: "prompt", behavior: "followUp" });
});

test("nothing written sends nothing, unless a picture is attached", () => {
	assert.deepEqual(sendingOf("", false, "steer", idle, []), { kind: "nothing" });
	assert.deepEqual(sendingOf("", true, "steer", idle, []), { kind: "prompt", behavior: undefined });
	assert.deepEqual(sendingOf("!", false, "steer", idle, []), { kind: "nothing" });
});

test("a built-in command runs, also while pi compacts; any other slash text is sent", () => {
	assert.deepEqual(sendingOf("/sending-test now  please", false, "steer", compacting, []), {
		kind: "command",
		command: compact,
		args: "now  please",
	});
	assert.deepEqual(sendingOf("/unknown x", false, "steer", idle, []), { kind: "prompt", behavior: undefined });
});

test("a ! line is the person's command, !! keeps it from the model", () => {
	assert.deepEqual(sendingOf("!ls -la", false, "steer", running, []), {
		kind: "bash",
		command: "ls -la",
		excludeFromContext: false,
	});
	assert.deepEqual(sendingOf("!! git status", false, "steer", idle, []), {
		kind: "bash",
		command: "git status",
		excludeFromContext: true,
	});
});

test("a message waits while pi compacts or summarizes; an extension's command goes at once", () => {
	assert.deepEqual(sendingOf("hi", false, "steer", compacting, [deploy]), { kind: "hold" });
	assert.deepEqual(sendingOf("hi", false, "steer", { ...idle, summarizingBranch: true }, []), { kind: "hold" });
	assert.deepEqual(sendingOf("/deploy prod", false, "steer", compacting, [deploy]), {
		kind: "prompt",
		behavior: undefined,
	});
});

test("Stop stops a retry's wait and a compaction before the run, the person's command last", () => {
	const retry = { attempt: 1, maxAttempts: 3, until: 0, error: "overloaded" };
	assert.equal(stoppingOf(idle), undefined);
	assert.equal(stoppingOf({ ...running, bash: true }), "run");
	assert.equal(stoppingOf({ ...running, retry }), "retry");
	assert.equal(stoppingOf({ ...running, compacting: "threshold" }), "compaction");
	assert.equal(stoppingOf({ ...idle, summarizingBranch: true }), "branchSummary");
	assert.equal(stoppingOf({ ...idle, bash: true }), "bash");
});
