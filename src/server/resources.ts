// What pi loads for a folder besides the conversation: context files, the files that replace or extend the system
// prompt, skills, prompt templates, themes and the fixed extensions, each with where it comes from, and what pi's
// loader warned of.

import { basename, dirname, resolve, sep } from "node:path";
import {
	DefaultResourceLoader,
	type ResourceDiagnostic,
	SettingsManager,
	type SourceInfo,
} from "@earendil-works/pi-coding-agent";
import type { FolderResources, ResourceInfo, ResourceSource, ResourceWarning } from "../protocol/methods.ts";
import { lockedExtensions } from "./extensions.ts";

/** Where pi says a skill, a template or a theme comes from. */
function sourceOf(info: SourceInfo | undefined): ResourceSource {
	if (info?.origin === "package") return { from: "package", name: info.source };
	return info?.scope === "project" ? { from: "project" } : { from: "person" };
}

/** A loader's diagnostics as warnings about one kind of resource. */
function warningsOf(kind: ResourceWarning["kind"], diagnostics: ResourceDiagnostic[]): ResourceWarning[] {
	return diagnostics.map(({ message, path, collision }) => ({
		kind,
		path: collision?.loserPath ?? path,
		message,
		shadowedBy: collision?.winnerPath,
	}));
}

/** The resources a session in `cwd` would load. */
export async function listResources(agentDir: string, cwd: string, projectTrusted: boolean): Promise<FolderResources> {
	const settingsManager = SettingsManager.create(cwd, agentDir, { projectTrusted });
	const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager, noExtensions: true });
	await loader.reload();
	const inAgentDir = (path: string) => path.startsWith(agentDir + sep);
	const file = (kind: ResourceInfo["kind"], path: string, source: ResourceSource | undefined): ResourceInfo => ({
		kind,
		name: basename(path),
		path,
		description: undefined,
		source,
	});
	// A context file of a folder above the project's is neither the person's nor the project's.
	const context = (path: string): ResourceSource | undefined => {
		if (inAgentDir(path)) return { from: "person" };
		return dirname(path) === resolve(cwd) ? { from: "project" } : undefined;
	};
	const prompt = (kind: ResourceInfo["kind"], path: string) =>
		file(kind, path, { from: inAgentDir(path) ? "person" : "project" });
	const system = loader.getSystemPromptSource();
	const skills = loader.getSkills();
	const prompts = loader.getPrompts();
	const themes = loader.getThemes();
	const resources: ResourceInfo[] = [
		...loader.getAgentsFiles().agentsFiles.map(({ path }) => file("context", path, context(path))),
		...(system ? [prompt("system-prompt", system.path)] : []),
		...loader.getAppendSystemPromptSources().map(({ path }) => prompt("append-system-prompt", path)),
		...skills.skills.map(
			(skill): ResourceInfo => ({
				kind: "skill",
				name: skill.name,
				path: skill.filePath,
				description: skill.description,
				source: sourceOf(skill.sourceInfo),
			}),
		),
		...prompts.prompts.map(
			(template): ResourceInfo => ({
				kind: "prompt",
				name: template.name,
				path: template.filePath,
				description: template.description,
				source: sourceOf(template.sourceInfo),
			}),
		),
		...themes.themes.map(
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
				description: undefined,
				// One of the person's pi install is named by its folder.
				...(source === "pi" || source === "pi-gui"
					? { path: undefined, source: { from: "builtin", app: source } }
					: { path: source, source: { from: "person" } }),
			}),
		),
	];
	return {
		resources,
		warnings: [
			...warningsOf("skill", skills.diagnostics),
			...warningsOf("prompt", prompts.diagnostics),
			...warningsOf("theme", themes.diagnostics),
		],
	};
}
