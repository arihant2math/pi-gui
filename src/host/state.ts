// The parts of a conversation's state that are read off a live pi session.

import type { Api, Model } from "@earendil-works/pi-ai";
import type { AgentSession, ExtensionShortcut, SourceInfo } from "@earendil-works/pi-coding-agent";
import type { KeyId } from "@earendil-works/pi-tui";
import type { CommandInfo, ModelRef, SessionState, ToolInfo } from "../protocol/session.ts";

/** A model as the page describes it. */
export function modelRef(model: Model<Api>): ModelRef {
	return {
		provider: model.provider,
		id: model.id,
		name: model.name,
		reasoning: model.reasoning,
		images: model.input.includes("image"),
		contextWindow: model.contextWindow,
	};
}

/** Where a resource comes from, in words. */
function origin(source: SourceInfo): string {
	if (source.origin === "package") return source.source;
	return source.scope === "temporary" ? "built in" : source.scope;
}

/** The model, the model that answered last, and the thinking levels. A session without a model holds a placeholder. */
export function readModel(
	session: AgentSession,
): Pick<SessionState, "model" | "routedModel" | "thinkingLevel" | "thinkingLevels"> {
	const model = session.model;
	const routed = session.routedModel?.model;
	return {
		model: model && model.provider !== "unknown" ? modelRef(model) : undefined,
		routedModel: routed ? modelRef(routed) : undefined,
		thinkingLevel: session.thinkingLevel,
		thinkingLevels: session.getAvailableThinkingLevels(),
	};
}

/** The models model cycling goes through. */
export function readScope(session: AgentSession): ModelRef[] {
	return session.scopedModels.map((scoped) => modelRef(scoped.model));
}

/** The settings a session mirrors. */
export function readSettings(
	session: AgentSession,
): Pick<SessionState, "steeringMode" | "followUpMode" | "autoCompaction" | "autoRetry"> {
	return {
		steeringMode: session.steeringMode,
		followUpMode: session.followUpMode,
		autoCompaction: session.autoCompactionEnabled,
		autoRetry: session.autoRetryEnabled,
	};
}

/** Every tool the session knows, with whether the model is told about it. */
export function readTools(session: AgentSession): ToolInfo[] {
	const active = new Set(session.getActiveToolNames());
	return session.getAllTools().map((tool) => ({
		name: tool.name,
		description: tool.description,
		active: active.has(tool.name),
		source: origin(tool.sourceInfo),
	}));
}

/**
 * The keys extensions bound, each with the shortcut it runs. pi's terminal keeps some keys from extensions for its own
 * editor; a page has no such keys, so none is held back.
 */
export function shortcutsOf(session: AgentSession): Map<KeyId, ExtensionShortcut> {
	return session.extensionRunner.getShortcuts({});
}

/** The keys extensions bound, as the page lists them. */
export function readShortcuts(session: AgentSession): SessionState["shortcuts"] {
	return [...shortcutsOf(session)].map(([key, { description }]) => ({ key, description }));
}

/** What the composer offers after `/` besides the built-in commands, in pi's order: extensions, prompts, skills. */
export function readCommands(session: AgentSession): CommandInfo[] {
	const commands: CommandInfo[] = [];
	for (const command of session.extensionRunner.getRegisteredCommands()) {
		commands.push({
			name: command.invocationName,
			description: command.description,
			kind: "extension",
			argumentHint: undefined,
			source: origin(command.sourceInfo),
		});
	}
	for (const template of session.promptTemplates) {
		commands.push({
			name: template.name,
			description: template.description,
			kind: "prompt",
			argumentHint: template.argumentHint,
			source: origin(template.sourceInfo),
		});
	}
	if (session.settingsManager.getEnableSkillCommands()) {
		for (const skill of session.resourceLoader.getSkills().skills) {
			commands.push({
				name: `skill:${skill.name}`,
				description: skill.description,
				kind: "skill",
				argumentHint: undefined,
				source: origin(skill.sourceInfo),
			});
		}
	}
	return commands;
}
