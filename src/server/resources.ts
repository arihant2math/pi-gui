// What pi loads for a folder besides the conversation: context files, skills, prompt templates, themes, the files
// that replace or extend the system prompt, and the fixed extensions.

import { basename } from "node:path";
import { DefaultResourceLoader, SettingsManager, type SourceInfo } from "@earendil-works/pi-coding-agent";
import type { ResourceInfo } from "../protocol/methods.ts";
import { lockedExtensions } from "./extensions.ts";

/** Where a resource comes from, in words: a package's name, or whose folder it lies in. */
function sourceOf(info: SourceInfo | undefined): string {
	if (!info) return "user";
	return info.origin === "package" ? info.source : info.scope;
}

/** The resources a session in `cwd` would load. */
export async function listResources(agentDir: string, cwd: string, projectTrusted: boolean): Promise<ResourceInfo[]> {
	const settingsManager = SettingsManager.create(cwd, agentDir, { projectTrusted });
	const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager, noExtensions: true });
	await loader.reload();
	const file = (kind: "context" | "system-prompt", path: string): ResourceInfo => ({
		kind,
		name: basename(path),
		path,
		description: undefined,
		source: path.startsWith(agentDir) ? "user" : "project",
	});
	const system = loader.getSystemPromptSource();
	return [
		...loader.getAgentsFiles().agentsFiles.map(({ path }) => file("context", path)),
		...(system ? [file("system-prompt", system.path)] : []),
		...loader.getAppendSystemPromptSources().map(({ path }) => file("system-prompt", path)),
		...loader.getSkills().skills.map(
			(skill): ResourceInfo => ({
				kind: "skill",
				name: skill.name,
				path: skill.filePath,
				description: skill.description,
				source: sourceOf(skill.sourceInfo),
			}),
		),
		...loader.getPrompts().prompts.map(
			(prompt): ResourceInfo => ({
				kind: "prompt",
				name: prompt.name,
				path: prompt.filePath,
				description: prompt.description,
				source: sourceOf(prompt.sourceInfo),
			}),
		),
		...loader.getThemes().themes.map(
			(theme): ResourceInfo => ({
				kind: "theme",
				name: theme.name ?? basename(theme.sourcePath ?? ""),
				path: theme.sourcePath,
				description: undefined,
				source: sourceOf(theme.sourceInfo),
			}),
		),
		...lockedExtensions(agentDir).map(
			({ name, source }): ResourceInfo => ({
				kind: "extension",
				name,
				path: undefined,
				description: undefined,
				source,
			}),
		),
	];
}
