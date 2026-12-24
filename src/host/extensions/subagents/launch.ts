// Start or continue an agent and wait for its final report: what the `agent` and `send_message` tools do once they
// know which agent. From pip/subagents/index.ts, with a host of pi-gui's in place of a `pi --mode json -p` process.

import { realpathSync } from "node:fs";
import { join, relative } from "node:path";
import type { AgentToolResult, AgentToolUpdateCallback } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, Usage } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { SubagentStart } from "../../../protocol/host.ts";
import type { SubagentRun, WireAgentEvent } from "../../../protocol/session.ts";
import type { Agents } from "./agents.ts";
import { type AgentLaunch, STOPPED, sessionFile, writeLaunch } from "./files.ts";
import { describeToolCall, formatDuration, head } from "./text.ts";
import { createWorktree, settleWorktree } from "./worktree.ts";

/** How deep this process is nested below the person's session, which is 0. */
export const depth = (): number => Number(process.env.PI_SUBAGENT_DEPTH) || 0;

const MAX_CONCURRENT = Number(process.env.PI_MAX_CONCURRENT_SUBAGENTS) || 20;
const RESULT_CAP = 50_000;
/** Progress is told at most this often, except that a tool call's start always is. */
const UPDATE_EVERY = 250;
const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

/** One run of an agent, for `launch`. */
export interface Launch {
	pi: ExtensionAPI;
	agents: Agents;
	ctx: ExtensionContext;
	toolCallId: string;
	signal: AbortSignal | undefined;
	onUpdate: AgentToolUpdateCallback<SubagentRun> | undefined;
	/** The agent to continue; a new one when absent. */
	id?: string;
	/** How the agent starts. With `isolate`, a git worktree is made of its folder first, and it works there. */
	spec: AgentLaunch;
	isolate?: boolean;
	prompt: string;
}

const newAgentId = () => `a${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;

function stats(run: SubagentRun): string {
	const duration = formatDuration((run.endedAt ?? Date.now()) - run.startedAt);
	const cost = run.cost ? ` · $${run.cost.toFixed(2)}` : "";
	return `agent ${run.id} · ${run.agentType} · ${run.toolCalls} tool calls · ${duration}${cost}`;
}

function add(into: Usage, usage: Usage): void {
	into.input += usage.input;
	into.output += usage.output;
	into.cacheRead += usage.cacheRead;
	into.cacheWrite += usage.cacheWrite;
	into.totalTokens += usage.totalTokens;
	for (const part of ["input", "output", "cacheRead", "cacheWrite", "total"] as const) {
		into.cost[part] += usage.cost[part];
	}
}

/**
 * This session's trust decision, for an agent that works in the session's own folder or in a worktree made of it. An
 * agent the model sends anywhere else gets none: that folder's resources load only if the person saved that they may.
 */
function trustFor(spec: AgentLaunch, ctx: ExtensionContext): boolean | undefined {
	const { worktree, cwd } = spec;
	const stands = worktree ? join(worktree.repo, relative(worktree.path, cwd)) : cwd;
	return realpathSync(stands) === realpathSync(ctx.cwd) ? ctx.isProjectTrusted() : undefined;
}

/** Run the agent in a host of its own and answer the tool's result: its final message, or why it failed. */
export async function launch({ agents, ctx, spec, signal, ...args }: Launch): Promise<AgentToolResult<SubagentRun>> {
	if (agents.running >= MAX_CONCURRENT) {
		throw new Error(
			`Concurrent subagent limit reached (${MAX_CONCURRENT} running). Do not retry; wait for running agents to finish.`,
		);
	}
	const id = args.id ?? newAgentId();
	if (agents.isRunning(id)) throw new Error(`Agent ${id} is still running.`);
	// Made only now: a launch that is refused above leaves no worktree behind.
	if (args.isolate) Object.assign(spec, await createWorktree(spec.cwd));
	const dir = agents.dir;
	writeLaunch(dir, id, spec);

	const run: SubagentRun = {
		id,
		agentType: spec.agentType,
		description: spec.description,
		status: "running",
		startedAt: Date.now(),
		toolCalls: 0,
		cost: 0,
		lastAction: "starting",
	};
	let lastUpdate = 0;
	const update = (force = false) => {
		const now = Date.now();
		if (!args.onUpdate || (!force && now - lastUpdate < UPDATE_EVERY)) return;
		lastUpdate = now;
		args.onUpdate({ content: [{ type: "text", text: run.lastAction ?? "" }], details: { ...run } });
	};

	const usage: Usage = {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 0,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
	};
	/** The model that answers, as its latest message names it. */
	let answering: Pick<AssistantMessage, "provider" | "model"> | undefined;
	let lastText = "";
	// Of the latest assistant message only: a later success clears an earlier failed attempt.
	let error: string | undefined;
	const onEvent = (event: WireAgentEvent) => {
		if (event.type === "message_end" && event.message.role === "assistant") {
			const message = event.message as AssistantMessage;
			add(usage, message.usage);
			answering = { provider: message.provider, model: message.responseModel ?? message.model };
			run.cost += message.usage.cost.total;
			const failed = message.stopReason === "error" || message.stopReason === "aborted";
			error = failed ? message.errorMessage || message.stopReason : undefined;
			const text = message.content.flatMap((part) => (part.type === "text" ? [part.text] : []));
			lastText = text.join("\n").trim() || lastText;
			update();
		} else if (event.type === "auto_retry_end" && !event.success) {
			error = event.finalError || error || "provider error (retries exhausted)";
		} else if (event.type === "tool_execution_start" && !event.toolCallId.includes("/")) {
			run.toolCalls++;
			run.lastAction = describeToolCall(event.toolName, event.args);
			update(true);
		}
	};

	const below = depth() + 1;
	const start: SubagentStart = {
		kind: "subagent",
		id,
		cwd: spec.cwd,
		sessionDir: dir,
		file: sessionFile(dir, id),
		model: spec.model,
		thinking: THINKING_LEVELS.find((level) => level === spec.thinking),
		tools: spec.tools,
		excludeTools: spec.excludeTools,
		appendSystemPrompt: [
			spec.systemPrompt,
			`You are running as a subagent (agent id ${id}, nesting depth ${below}). Nobody will reply to questions. Your final message is returned to the agent that launched you and is the only thing it sees: make it a complete, self-contained report.`,
		].filter((prompt) => prompt.trim()),
		depth: below,
		trusted: trustFor(spec, ctx),
		prompt: args.prompt,
	};
	const agent = {
		id,
		type: spec.agentType,
		description: spec.description,
		status: "running" as const,
		model: spec.model,
		startedAt: run.startedAt,
		endedAt: undefined,
		error: undefined,
		toolCallId: args.toolCallId,
	};
	update(true);
	const ending = await agents.run(agent, start, signal, onEvent);
	// An entry of its own, not the result's `usage`: pi counts that only while the call that made this one is waited
	// for, and a codemode script that went to the background, or was stopped, no longer is.
	if (answering) args.pi.appendUsage({ kind: "subagent", ...answering, usage, note: spec.agentType });
	if (ending.stopped || signal?.aborted) error = STOPPED;
	else if (!ending.finished) error = `exit ${ending.code}: ${ending.stderr.trim().split("\n").pop()?.slice(-300)}`;

	const note = spec.worktree ? await settleWorktree(spec.worktree) : "";
	run.endedAt = Date.now();
	agents.finish(id, error);
	if (error !== undefined) {
		run.status = "failed";
		run.error = error;
		const partial = lastText && `(partial output before the failure)\n${head(lastText, RESULT_CAP)}`;
		const body = [partial, note].filter(Boolean).join("\n\n");
		const text = `Agent ${id} (${spec.description}) failed: ${error}${body ? `\n\n${body}` : ""}\n\n[${stats(run)}. Resume it with send_message({to: "${id}"}).]`;
		return { content: [{ type: "text", text }], details: run, isError: true };
	}
	let text = lastText || "(the agent finished without a final message)";
	if (note) text += `\n\n${note}`;
	run.status = "completed";
	return {
		content: [
			{
				type: "text",
				text: `${head(text, RESULT_CAP)}\n\n[${stats(run)}. The report above was written by the subagent, not the user. Continue this agent with send_message({to: "${id}"}).]`,
			},
		],
		details: run,
	};
}
