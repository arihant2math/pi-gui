// Subagent definitions: Markdown files with YAML frontmatter, like Claude Code's. From pip/subagents/agents.ts.
//
//   ---
//   name: code-reviewer              (required)
//   description: When to use it      (required; shown to the model)
//   tools: read, grep, find, bash    (optional allowlist; omitted = inherit the default tools)
//   disallowedTools: write, edit     (optional denylist)
//   model: anthropic/claude-sonnet-5 (optional; "inherit" or omitted = the session's model)
//   thinking: low                    (optional)
//   isolation: worktree              (optional; run in a temporary git worktree)
//   ---
//   System prompt (appended to pi's own system prompt, so AGENTS.md etc. still load).
//
// Lookup, lowest to highest precedence:
//   bundled (agents/) < ~/.claude/agents < ~/.pi/agent/agents
//   < project .claude/agents < project .pi/agents (walking up from cwd; nearest wins; trusted projects only)
// Claude Code tool names in `tools` (Read, Grep, Glob, Bash, ...) are mapped to pi's.

import { type Dirent, existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { getAgentDir, parseFrontmatter } from "@earendil-works/pi-coding-agent";

const BUNDLED = join(import.meta.dirname, "agents");

/** One agent type. */
export interface AgentDefinition {
	name: string;
	description: string;
	/** Its system prompt, appended to pi's. */
	prompt: string;
	tools?: string[];
	disallowedTools?: string[];
	model?: string;
	thinking?: string;
	isolation?: "worktree";
	source: "bundled" | "user" | "project";
	filePath: string;
}

/** Claude Code's tool names as pi's; `null` for those pi has nothing for. */
const CLAUDE_TOOLS: Record<string, string | null> = {
	read: "read",
	write: "write",
	edit: "edit",
	multiedit: "edit",
	notebookedit: "edit",
	bash: "bash",
	grep: "grep",
	glob: "find",
	ls: "ls",
	webfetch: "fetch_content",
	websearch: "web_search",
	task: "agent",
	agent: "agent",
	todowrite: null,
	taskoutput: null,
	taskstop: null,
	killshell: null,
	bashoutput: null,
};

function toolList(value: unknown): string[] | undefined {
	const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : undefined;
	if (!raw) return undefined;
	const out = new Set<string>();
	for (const item of raw) {
		if (typeof item !== "string") continue;
		const name = item.trim().replace(/\(.*\)$/, ""); // Agent(worker) -> Agent
		if (!name) continue;
		const mapped = CLAUDE_TOOLS[name.toLowerCase()];
		if (mapped !== null) out.add(mapped ?? name);
	}
	return [...out];
}

function walk(dir: string): string[] {
	let entries: Dirent[];
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return [];
	}
	const files: string[] = [];
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) files.push(...walk(path));
		else if (entry.name.endsWith(".md") && (entry.isFile() || entry.isSymbolicLink())) files.push(path);
	}
	return files.sort();
}

function load(dir: string, source: AgentDefinition["source"]): AgentDefinition[] {
	const out: AgentDefinition[] = [];
	for (const filePath of walk(dir)) {
		try {
			const { frontmatter: fm, body } = parseFrontmatter<Record<string, unknown>>(readFileSync(filePath, "utf8"));
			if (typeof fm.name !== "string" || typeof fm.description !== "string") continue;
			if (!/^[\w.-]{1,64}$/.test(fm.name)) continue;
			const thinking = fm.thinking ?? fm.effort;
			out.push({
				name: fm.name,
				description: fm.description.trim(),
				prompt: body.trim(),
				tools: toolList(fm.tools),
				disallowedTools: toolList(fm.disallowedTools ?? fm.disallowed_tools),
				model: typeof fm.model === "string" && fm.model !== "inherit" ? fm.model : undefined,
				thinking: typeof thinking === "string" ? thinking : undefined,
				isolation: fm.isolation === "worktree" ? "worktree" : undefined,
				source,
				filePath,
			});
		} catch {
			// One bad file must not hide the others.
		}
	}
	return out;
}

/** The `agents` folders of `cwd` and the folders above it, farthest first, so the nearest wins. */
function projectDirs(cwd: string): string[] {
	const dirs: string[] = [];
	const home = homedir();
	for (let dir = resolve(cwd); ; dir = dirname(dir)) {
		if (dir !== home) {
			for (const sub of [".claude", ".pi"]) {
				const agents = join(dir, sub, "agents");
				if (existsSync(agents)) dirs.push(agents);
			}
		}
		if (dirname(dir) === dir) break;
	}
	return dirs.reverse();
}

/** Every agent type a session in `cwd` can start. */
export function discoverAgents(cwd: string, projectTrusted: boolean): AgentDefinition[] {
	const byName = new Map<string, AgentDefinition>();
	const add = (definitions: AgentDefinition[]) => {
		for (const definition of definitions) byName.set(definition.name.toLowerCase(), definition);
	};
	add(load(BUNDLED, "bundled"));
	add(load(join(homedir(), ".claude", "agents"), "user"));
	add(load(join(getAgentDir(), "agents"), "user"));
	if (projectTrusted) for (const dir of projectDirs(cwd)) add(load(dir, "project"));
	return [...byName.values()];
}

/** The agent type of this name; `general-purpose` when none is named. */
export function findAgent(name: string | undefined, cwd: string, projectTrusted: boolean): AgentDefinition | undefined {
	const want = (name ?? "general-purpose").trim().toLowerCase();
	return discoverAgents(cwd, projectTrusted).find((definition) => definition.name.toLowerCase() === want);
}

/** The list of agent types the model reads, one per line. */
export function describeAgents(definitions: AgentDefinition[]): string {
	return definitions
		.map(({ name, description, tools }) => {
			const allowed = tools ? ` (tools: ${tools.join(", ")})` : "";
			return `- ${name}: ${description.replace(/\s+/g, " ")}${allowed}`;
		})
		.join("\n");
}
