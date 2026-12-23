// A side session as pi-btw makes one: a second session of pi in this process, in memory, seeded with messages, under
// the main conversation's system prompt with pi-btw's words after it, with a fixed list of tools and no extensions,
// skills, prompts or context files. It shares the main session's models, sign-ins and settings.

import type { AgentMessage, ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { Api, Model } from "@earendil-works/pi-ai";
import {
	type AgentSession,
	createAgentSession,
	createExtensionRuntime,
	type ResourceLoader,
	SessionManager,
} from "@earendil-works/pi-coding-agent";
import type { SideMode } from "../../../protocol/session.ts";

/** The tools of a side session, by the thread's mode: pi's coding tools, or for a read-only thread those that read. */
export const TOOLS: Record<SideMode, readonly string[]> = {
	contextual: ["read", "bash", "edit", "write"],
	tangent: ["read", "bash", "edit", "write"],
	readonly: ["read", "grep", "find", "ls"],
};

/** What a side session is told after the main conversation's system prompt. */
export const SIDE_PROMPT = [
	"You are having an aside conversation with the user, separate from their main working session.",
	"If main session messages are provided, they are for context only — that work is being handled by another agent.",
	"If no main session messages are provided, treat this as a fully contextless tangent thread and rely only on the user's words plus your general instructions.",
	"Focus on answering the user's side questions, helping them think through ideas, or planning next steps.",
	"Do not act as if you need to continue unfinished work from the main session unless the user explicitly asks you to prepare something for injection back to it.",
].join(" ");

/** What the session that summarizes a thread is told instead. */
export const SUMMARY_PROMPT =
	"Summarize the side conversation concisely. Preserve key decisions, plans, insights, risks, and action items. Output only the summary.";

/** The tools a side session really has, said after everything the main conversation's prompt claims. */
function capabilities(cwd: string, tools: readonly string[]): string {
	return [
		"<btw_capabilities>",
		`Workspace for built-in file and shell tools: local ${cwd}.`,
		tools.length > 0
			? `Available tools in this BTW session: ${tools.join(", ")}.`
			: "No tools are available in this BTW session.",
		"This capability list is authoritative for this child session.",
		"Tool and skill instructions inherited from the main session may describe tools that are unavailable here.",
		"Previous tool calls in inherited conversation are historical context, not available capabilities.",
		"Only call tools listed above; do not infer additional tools from the main session.",
		"</btw_capabilities>",
	].join("\n");
}

/** A loader that brings a system prompt and what follows it, and nothing else. */
function loader(systemPrompt: string, append: string[]): ResourceLoader {
	const extensions = { extensions: [], errors: [], runtime: createExtensionRuntime() };
	return {
		getExtensions: () => extensions,
		getSkills: () => ({ skills: [], diagnostics: [] }),
		getPrompts: () => ({ prompts: [], diagnostics: [] }),
		getThemes: () => ({ themes: [], diagnostics: [] }),
		getAgentsFiles: () => ({ agentsFiles: [] }),
		getSystemPrompt: () => systemPrompt,
		getSystemPromptSource: () => undefined,
		getAppendSystemPrompt: () => append,
		getAppendSystemPromptSources: () => [],
		extendResources: () => {},
		reload: async () => {},
	};
}

/** What a side session is made of. */
export interface ChildOptions {
	/** The main session, whose models, sign-ins and settings the side session uses. */
	main: AgentSession;
	cwd: string;
	/** The system prompt the main conversation's model last saw. */
	systemPrompt: string;
	/** `SIDE_PROMPT` or `SUMMARY_PROMPT`. */
	instructions: string;
	model: Model<Api>;
	thinkingLevel: ThinkingLevel;
	tools: readonly string[];
	/** The messages it starts from. */
	messages: readonly AgentMessage[];
}

/** A side session. */
export async function createChild(options: ChildOptions): Promise<AgentSession> {
	const { main, cwd, model, thinkingLevel, tools } = options;
	const sessionManager = SessionManager.inMemory(cwd);
	// The session reads its context from the manager when it is made, so the messages go in first.
	for (const message of options.messages) sessionManager.appendMessage(message as never);
	const { session } = await createAgentSession({
		cwd,
		sessionManager,
		settingsManager: main.settingsManager,
		modelRuntime: main.modelRuntime,
		model,
		thinkingLevel,
		tools: [...tools],
		resourceLoader: loader(options.systemPrompt, [options.instructions, capabilities(cwd, tools)]),
	});
	return session;
}
