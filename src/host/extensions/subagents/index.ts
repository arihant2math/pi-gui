// Claude Code-style subagents, as pip's subagents extension gives them to pi: the tools `agent` and `send_message`.
//
// `agent` starts a subagent with a fresh context, an agent type's system prompt (appended to pi's, so AGENTS.md still
// loads), its tool allowlist and its model; only the final message comes back. The call blocks until the subagent has
// finished; to run one in the background, the model calls it from codemode with `background()`. Subagents' sessions
// stay under `<agent dir>/subagents/<parent session id>/`, so `send_message` can continue a finished one with its
// history. Nesting is capped by PI_SUBAGENT_MAX_DEPTH (default 3): at the limit the tools are not registered.
//
// Unlike pip's, a subagent here is a host of pi-gui (`child.ts`), so it has this host's extensions and the page can
// follow its conversation (`agents.ts`).

import { existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import type { Feature, HostContext } from "../../feature.ts";
import { Agents } from "./agents.ts";
import { type AgentDefinition, describeAgents, discoverAgents, findAgent } from "./definitions.ts";
import { type AgentLaunch, readLaunch } from "./files.ts";
import { depth, type Launch, launch } from "./launch.ts";
import { oneLine } from "./text.ts";

const MAX_DEPTH = Number(process.env.PI_SUBAGENT_MAX_DEPTH) || 3;

const describeAgentTool = (
	definitions: AgentDefinition[],
) => `Launch a subagent: a separate pi process with a fresh context that works autonomously and returns only its final report.
Use it for broad searches, noisy side work, or independent tasks in parallel (several calls in one message run concurrently); not for a single quick read or grep. It sees only your prompt: include the goal, paths, context, constraints and what to report.
To keep working while it runs, call it from codemode with background(). Continue a finished agent with send_message({to: id, message}).

Types (subagent_type, default general-purpose):
${describeAgents(definitions)}`;

// A host has one session at a time, and its feature's two halves share that session's subagents.
const agentsByHost = new WeakMap<HostContext, Agents>();

function agentsOf(host: HostContext): Agents {
	const agents = agentsByHost.get(host) ?? new Agents(host);
	agentsByHost.set(host, agents);
	return agents;
}

function extension(pi: ExtensionAPI, agents: Agents): void {
	if (depth() >= MAX_DEPTH) return;
	pi.on("session_start", (_event, ctx) => agents.restore(ctx.sessionManager.getSessionId()));

	const launches = new Set<Promise<unknown>>();
	const start = (options: Omit<Launch, "pi" | "agents">) => {
		const launched = launch({ pi, agents, ...options });
		launches.add(launched);
		return launched.finally(() => launches.delete(launched));
	};
	// Once this is over the session takes no more entries, and what a subagent used is written when it has ended.
	pi.on("session_shutdown", async () => {
		agents.stopAll();
		await Promise.allSettled(launches);
	});

	const registerAgentTool = (definitions: AgentDefinition[]) =>
		pi.registerTool({
			name: "agent",
			label: "Agent",
			description: describeAgentTool(definitions),
			promptSnippet: "Delegate a task to a subagent with its own context window",
			promptGuidelines: [
				"Delegate broad codebase searches and self-contained side tasks to subagents (agent tool) to keep your context small; launch independent agents in parallel in one message.",
			],
			parameters: Type.Object({
				description: Type.String({ description: "Short (3-6 word) label" }),
				prompt: Type.String({ description: "The complete, self-contained task" }),
				subagent_type: Type.Optional(Type.String()),
				model: Type.Optional(Type.String({ description: "provider/id override" })),
				thinking: Type.Optional(Type.String({ description: "off, minimal, low, medium, high or xhigh" })),
				isolation: Type.Optional(
					Type.Literal("worktree", { description: "Run in a temporary git worktree (removed if unchanged)" }),
				),
				cwd: Type.Optional(Type.String()),
			}),
			async execute(toolCallId, params, signal, onUpdate, ctx) {
				const definition = findAgent(params.subagent_type, ctx.cwd, ctx.isProjectTrusted());
				if (!definition) {
					const names = discoverAgents(ctx.cwd, ctx.isProjectTrusted()).map(({ name }) => name);
					throw new Error(`Unknown subagent_type "${params.subagent_type}". Available: ${names.join(", ")}`);
				}
				const inherits = !params.model && !definition.model;
				const spec: AgentLaunch = {
					agentType: definition.name,
					description: oneLine(params.description, 80),
					cwd: params.cwd ? resolve(ctx.cwd, params.cwd) : ctx.cwd,
					model:
						params.model ?? definition.model ?? (ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined),
					// The session's thinking level goes with the session's model only.
					thinking: params.thinking ?? definition.thinking ?? (inherits ? pi.getThinkingLevel() : undefined),
					tools: definition.tools,
					excludeTools: definition.disallowedTools,
					systemPrompt: definition.prompt,
				};
				const isolate = (params.isolation ?? definition.isolation) === "worktree";
				return start({ ctx, toolCallId, signal, onUpdate, spec, isolate, prompt: params.prompt });
			},
		});

	registerAgentTool(discoverAgents(process.cwd(), false));
	// Once the session's folder and whether it is trusted are known, its own agent types join the description.
	pi.on("session_start", (_event, ctx) => void registerAgentTool(discoverAgents(ctx.cwd, ctx.isProjectTrusted())));

	pi.registerTool({
		name: "send_message",
		label: "Send message",
		description:
			"Continue a finished subagent: sends it a new message and resumes it with its full previous history (same type, tools and model). Use it for follow-ups instead of spawning a fresh agent that would need all the context again.",
		promptSnippet: "Continue a previous subagent by id",
		parameters: Type.Object({
			to: Type.String({ description: "Agent id returned by the agent tool (e.g. a1b2c3)" }),
			message: Type.String({ description: "The follow-up instruction" }),
		}),
		async execute(toolCallId, params, signal, onUpdate, ctx) {
			const id = params.to.trim();
			const spec = readLaunch(agents.dir, id);
			if (!spec) throw new Error(`No subagent "${id}" in this session.`);
			// A worktree that was removed leaves the agent the folder in the repository it stood for.
			if (spec.worktree && !existsSync(spec.worktree.path)) {
				spec.cwd = join(spec.worktree.repo, relative(spec.worktree.path, spec.cwd));
				spec.worktree = undefined;
			}
			return start({ ctx, toolCallId, signal, onUpdate, id, spec, prompt: params.message });
		},
	});

	pi.registerCommand("agents", {
		description: "List available subagent types",
		handler: async (_args, ctx) => {
			const lines = discoverAgents(ctx.cwd, ctx.isProjectTrusted()).map(
				({ name, source, filePath, description }) =>
					`${name} [${source}] ${filePath}\n  ${oneLine(description, 120)}`,
			);
			ctx.ui.notify(lines.join("\n"), "info");
		},
	});
}

/** The `agent` and `send_message` tools, and the session's subagents as the page follows them. */
export const subagents: Feature = {
	name: "subagents",
	title: "Subagents",
	extension: (host) => (pi) => extension(pi, agentsOf(host)),
};
