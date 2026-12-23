// What scripts see of the tools: `ALL_TOOLS`, and the catalog pi's codemode answers `api()`, `searchTools()`,
// `describeTool()`, and `describeNamespace()` from, so the two are interchangeable from a script's point of view.
// From the owner's pip/codemode/catalog.ts.

import { toCodemodeIdentifier } from "@earendil-works/pi-codemode";
import { renderToolSample } from "@earendil-works/pi-codemode/declarations";
import type { DiscoveryCatalog, DiscoveryTool } from "@earendil-works/pi-codemode/discovery";
import type { ExtensionToolContext, ToolNamespace } from "@earendil-works/pi-coding-agent";
import type { CatalogEntry } from "./protocol.ts";

type AgentTool = ExtensionToolContext["tools"][number];

const CODEMODE_TOOL_NAME = "codemode";
const TEXT_OUTPUT_SCHEMA = { type: "string" };

export interface ToolInfo {
	guidelines(name: string): readonly string[];
	namespace(name: string): ToolNamespace | undefined;
}

/** Tools a script may call: every callable tool but codemode itself. */
export function callableTools(tools: readonly AgentTool[]): AgentTool[] {
	return tools.filter((tool) => tool.name !== CODEMODE_TOOL_NAME);
}

/** The tool as codemode declares it: its description followed by its prompt guidelines. */
function declaration(tool: AgentTool, guidelines: readonly string[]): DiscoveryTool {
	const bullets = guidelines.flatMap((guideline) => (guideline.trim() ? [`- ${guideline.trim()}`] : []));
	return {
		name: tool.name,
		description: bullets.length > 0 ? `${tool.description.trim()}\n\n${bullets.join("\n")}` : tool.description,
		inputSchema: tool.parameters as never,
		outputSchema: (tool.outputSchema ?? TEXT_OUTPUT_SCHEMA) as never,
	};
}

export class Catalog {
	readonly tools: AgentTool[];
	readonly #info: ToolInfo;

	constructor(tools: readonly AgentTool[], info: ToolInfo) {
		this.tools = callableTools(tools);
		this.#info = info;
	}

	/** `ALL_TOOLS`. */
	all(): CatalogEntry[] {
		return this.tools.map((tool) => ({
			name: toCodemodeIdentifier(tool.name),
			description: renderToolSample(declaration(tool, this.#info.guidelines(tool.name))),
		}));
	}

	/** What `api()` and the older lookups answer from. */
	discovery(): DiscoveryCatalog {
		const namespaces = new Map<string, ToolNamespace>();
		const tools = this.tools.map((tool) => {
			const namespace = this.#info.namespace(tool.name);
			if (namespace) namespaces.set(namespace.name, namespace);
			return {
				...declaration(tool, this.#info.guidelines(tool.name)),
				...(namespace ? { namespace: namespace.name } : {}),
			};
		});
		return { tools, namespaces: [...namespaces.values()] };
	}
}
