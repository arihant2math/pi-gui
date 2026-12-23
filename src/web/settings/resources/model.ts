// The Resources section's model: what pi loaded for a folder as groups of rows in the section's order, each row with
// its words, and the rule for when the list is long enough to search. Pure functions of what the server answered.

import type { FolderResources, ResourceInfo, ResourceSource, ResourceWarning } from "../../../protocol/methods.ts";
import { shortPath } from "../../stores/info.ts";
import { messages } from "./messages.ts";

/** A group of the section, in the order they stand. */
export const GROUPS = ["context", "system", "skills", "prompts", "themes", "extensions"] as const;

/** One of the section's groups. */
export type GroupId = (typeof GROUPS)[number];

/** One resource as a row. */
export interface ResourceRow {
	key: string;
	label: string;
	/** A muted line under the label. */
	description: string | undefined;
	/** Where it comes from, in words. */
	source: string | undefined;
	/** The file to copy the path of. */
	path: string | undefined;
}

/** A group's rows, and what pi warned of about its kind. */
export interface ResourceGroup {
	id: GroupId;
	rows: ResourceRow[];
	warnings: string[];
}

/** From how many rows the list gets a search field. */
export const SEARCH_FROM = 20;

const GROUP_OF: Record<ResourceInfo["kind"], GroupId> = {
	context: "context",
	"system-prompt": "system",
	"append-system-prompt": "system",
	skill: "skills",
	prompt: "prompts",
	theme: "themes",
	extension: "extensions",
};

const WARNED: Record<ResourceWarning["kind"], GroupId> = { skill: "skills", prompt: "prompts", theme: "themes" };

/** A package as people name it, from how pi's settings write it: "npm:pi-btw@1.2" is pi-btw, a repository owner/name. */
export function packageName(source: string): string {
	if (source.startsWith("npm:")) {
		const spec = source.slice(4);
		const version = spec.indexOf("@", 1);
		return version === -1 ? spec : spec.slice(0, version);
	}
	const remote = /^(git:|https?:\/\/|ssh:\/\/)/.test(source);
	const parts = source
		.replace(/@[^/@]*$/, "")
		.replace(/\.git$/, "")
		.split(/[/:]/)
		.filter((part) => part !== "");
	return parts.slice(remote ? -2 : -1).join("/") || source;
}

/** Where a resource comes from, in words. */
export function sourceWords(source: ResourceSource): string {
	switch (source.from) {
		case "person":
			return messages.yours;
		case "project":
			return messages.thisProject;
		case "package":
			return packageName(source.name);
		case "builtin":
			return source.app === "pi" ? messages.pi : messages.thisApp;
	}
}

function rowOf(resource: ResourceInfo, index: number, home: string | undefined): ResourceRow {
	const short = resource.path === undefined ? undefined : shortPath(resource.path, home);
	const named = GROUP_OF[resource.kind] === "context" || GROUP_OF[resource.kind] === "system" ? short : undefined;
	return {
		key: `${resource.kind}:${resource.path ?? resource.name}:${index}`,
		label: named ?? resource.name,
		description:
			resource.kind === "system-prompt"
				? messages.replacesSystemPrompt
				: resource.kind === "append-system-prompt"
					? messages.addsToSystemPrompt
					: resource.kind === "extension"
						? short
						: resource.description,
		source: resource.source === undefined ? undefined : sourceWords(resource.source),
		path: resource.path,
	};
}

function warningWords(warning: ResourceWarning, home: string | undefined): string {
	if (warning.path === undefined) return warning.message;
	const path = shortPath(warning.path, home);
	return warning.shadowedBy === undefined
		? messages.warned(path, warning.message)
		: messages.shadowed(path, shortPath(warning.shadowedBy, home));
}

/** Whether a row has `query` (lower case) in its words. */
function matches(row: ResourceRow, query: string): boolean {
	return [row.label, row.description, row.source].some((words) => words?.toLowerCase().includes(query));
}

/**
 * The groups to draw, in order: a group without rows or warnings is left out, except Context files, which stays to
 * say there are none. With a `query` only the rows matching it stay, and nothing else.
 */
export function resourceGroups(found: FolderResources, home: string | undefined, query: string): ResourceGroup[] {
	const asked = query.trim().toLowerCase();
	const rows = found.resources.map((resource, index) => ({
		group: GROUP_OF[resource.kind],
		row: rowOf(resource, index, home),
	}));
	return GROUPS.map((id) => ({
		id,
		rows: rows.filter(({ group, row }) => group === id && matches(row, asked)).map(({ row }) => row),
		warnings:
			asked === ""
				? found.warnings.filter(({ kind }) => WARNED[kind] === id).map((warning) => warningWords(warning, home))
				: [],
	})).filter(
		(group) => group.rows.length > 0 || group.warnings.length > 0 || (group.id === "context" && asked === ""),
	);
}
