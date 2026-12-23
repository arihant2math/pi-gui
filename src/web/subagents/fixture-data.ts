// The subagents' fixture states: a session whose agent ran subagents itself and through a script, messaged one and
// has three still running (or, at rest, none), and the conversations of three of them: one finished, one failed, one
// running. Built as the conversation's own fixtures are.

import type { SessionSnapshot, Subagent, SubagentRun } from "../../protocol/session.ts";
import {
	activity,
	ago,
	assistant,
	entries,
	OTHER_MODEL,
	snapshot,
	system,
	text,
	thinking,
	toolCall,
	toolResult,
	user,
} from "../conversation/fixtures/build.ts";

/** When the fixtures' run began, and each later moment by its seconds after that. */
const at = (seconds: number) => ago(240 - seconds);

/** The note the tools append to a result for the model. */
function note(id: string, type: string, calls: number, time: string, how: string): string {
	return `[agent ${id} · ${type} · ${calls} tool calls · ${time}. ${how}]`;
}

const written = (id: string) =>
	`The report above was written by the subagent, not the user. Continue this agent with send_message({to: "${id}"}).`;

/** A call's details: how its subagent's run stands. Typed as a result's details, which are any JSON. */
function run(id: string, agentType: string, from: number, more: Partial<SubagentRun>): Json {
	const whole: SubagentRun = {
		id,
		agentType,
		status: "completed",
		startedAt: at(from),
		toolCalls: 0,
		cost: 0,
		...more,
	};
	return whole as unknown as Json;
}

type Json = NonNullable<Parameters<typeof toolResult>[3]>["details"];

function listed(id: string, type: string, description: string, from: number, more: Partial<Subagent>): Subagent {
	return {
		id,
		type,
		description,
		status: "completed",
		model: "anthropic/claude-opus-5-5",
		startedAt: at(from),
		endedAt: undefined,
		error: undefined,
		toolCallId: undefined,
		...more,
	};
}

const FIND_REPORT = `## Where the config is loaded

The loader is \`loadConfig\` in \`src/config/load.ts\`. It reads, in this order:

1. \`defaults.json\` beside the binary
2. \`~/.webshop/config.json\`
3. \`./webshop.config.json\` in the project
4. environment variables that start with \`WEBSHOP_\`

A later source wins. \`src/cli.ts:41\` calls it once at start; \`src/server/reload.ts:17\` calls it again on \`SIGHUP\`.`;

const ENV_REPORT = `\`WEBSHOP_CONFIG_DIR\` is read in two places:

- \`src/config/load.ts:22\`, to find the config folder
- \`src/config/paths.ts:9\`, again, for the cache folder beside it

The second read ignores the \`--config-dir\` flag.`;

const OVERLOADED = "The model stopped answering: 529 overloaded.";

const find = toolCall("toolu_01FindConfigLoader0000001", "agent", {
	description: "Find the config loader",
	prompt:
		"Find where this project loads its configuration.\n\nLook for the function that reads config files and environment variables, and for every place that calls it. Report the file paths with line numbers and the order in which the sources are read. Do not change any file.",
	subagent_type: "explore",
});
const tests = toolCall("toolu_01ReviewParserTests000002", "agent", {
	description: "Review the parser tests",
	prompt:
		"Read test/parser and say which behaviours of src/parser have no test. Run the tests first and include what fails.",
});
const SCRIPT = `// Read each config source in its own subagent
const sources = ["defaults.json", "user config", "project config", "environment", "flags", "reload"];
const reports = await Promise.allSettled(
  sources.map((source) =>
    tools.agent({ description: \`Trace \${source}\`, prompt: \`Trace how "\${source}" reaches loadConfig.\`, subagent_type: "explore" }),
  ),
);
return reports.map((report) => report.status);`;
const script = toolCall("toolu_01TraceEverySource00000003", "codemode", { code: SCRIPT });
const SOURCES = ["defaults.json", "user config", "project config", "environment", "flags", "reload"];
const traced = SOURCES.map((source, index) => ({
	id: `${script.id}/${index + 1}`,
	name: "agent",
	status: index === 4 ? ("error" as const) : ("ok" as const),
	arguments: {
		description: `Trace ${source}`,
		prompt: `Trace how "${source}" reaches loadConfig.`,
		subagent_type: "explore",
	},
	durationMs: 21_000 + index * 2600,
	...(index === 4 ? { error: `Agent 5f1a2b4 (Trace flags) failed: ${OVERLOADED}` } : {}),
}));
const message = toolCall("toolu_01AskAboutConfigDir0000004", "send_message", {
	to: "a1b2c3d",
	message: "Also list every place that reads WEBSHOP_CONFIG_DIR.",
});
const notes = toolCall("toolu_01CheckReleaseNotes000005", "agent", {
	description: "Check the release notes for config changes",
	prompt: "Read CHANGELOG.md and list every change to configuration since 2.0.",
	subagent_type: "explore",
	model: `${OTHER_MODEL.provider}/${OTHER_MODEL.id}`,
});
const compare = toolCall("toolu_01CompareCliParsers0000006", "agent", {
	description: "Compare the two CLI parsers",
	prompt: "Compare src/cli/args.ts with src/cli/legacy-args.ts and say which flags only one of them knows.",
});
const issues = toolCall("toolu_01SummarizeOpenIssues00007", "agent", {
	description: "Summarize open issues about config",
	prompt: "Search the issue tracker for open issues about configuration and summarize them in five lines.",
	subagent_type: "explore",
});

/** The three subagents still running in the working state, with what each does now. */
const GOING = [
	{
		call: notes,
		id: "c7d8e9f",
		type: "explore",
		from: 192,
		toolCalls: 4,
		cost: 0.03,
		lastAction: "read CHANGELOG.md",
	},
	{
		call: compare,
		id: "0a9b8c7",
		type: "general-purpose",
		from: 193,
		toolCalls: 7,
		cost: 0.11,
		lastAction: "bash diff <(node src/cli/args.ts --help) <(node src/cli/legacy-args.ts --help)",
	},
	{
		call: issues,
		id: "6d5e4f3",
		type: "explore",
		from: 194,
		toolCalls: 1,
		cost: 0,
		lastAction: "bash gh issue list --search config",
	},
];

const REPORTS: Record<string, string> = {
	c7d8e9f: "Three changes since 2.0: `WEBSHOP_CONFIG_DIR` (2.3), the project file (2.6) and reload on `SIGHUP` (2.9).",
	"0a9b8c7": "`legacy-args.ts` alone knows `--config`; `args.ts` alone knows `--config-dir` and `--no-env`.",
	"6d5e4f3":
		"Four open issues. Two ask for a `--print-config` flag; two report the cache folder ignoring `--config-dir`.",
};

/** The session's subagents as its state lists them; `going` leaves the last three running. */
function subagents(going: boolean): Subagent[] {
	return [
		listed("a1b2c3d", "explore", "Find the config loader", 150, { endedAt: at(171), toolCallId: message.id }),
		listed("e4f5a6b", "general-purpose", "Review the parser tests", 3, {
			status: "failed",
			endedAt: at(34),
			error: OVERLOADED,
			toolCallId: tests.id,
		}),
		...traced.map((call, index) =>
			listed(`5f1a2b${index}`, "explore", call.arguments.description, 60, {
				status: call.status === "ok" ? "completed" : "failed",
				endedAt: at(60 + call.durationMs / 1000),
				error: call.status === "ok" ? undefined : OVERLOADED,
				toolCallId: call.id,
			}),
		),
		...GOING.map(({ call, id, type, from }, index) =>
			listed(id, type, String(call.arguments.description), from, {
				status: going ? "running" : "completed",
				endedAt: going ? undefined : at(214 + index * 4),
				model: typeof call.arguments.model === "string" ? call.arguments.model : "anthropic/claude-opus-5-5",
				toolCallId: call.id,
			}),
		),
	];
}

/** The session's main conversation: three subagents running when `going`, else all at rest under an answer. */
export function mainSnapshot(name: string, going: boolean): SessionSnapshot {
	const first = [
		system(at(0)),
		user(at(0), "Find out how the config is loaded, and check the parser's tests while you're at it."),
		assistant(at(1), [find, tests]),
		toolResult(
			at(46),
			find,
			`${FIND_REPORT}\n\n${note("a1b2c3d", "explore", 6, "43s · $0.08", written("a1b2c3d"))}`,
			{
				details: run("a1b2c3d", "explore", 3, { endedAt: at(46), toolCalls: 6, cost: 0.08 }),
				durationMs: 43_200,
			},
		),
		toolResult(
			at(34),
			tests,
			`Agent e4f5a6b (Review the parser tests) failed: ${OVERLOADED}\n\n(partial output before the failure)\nThe suite has 41 tests and 2 fail: \`parses nested quotes\` and \`keeps the last token\`.\n\n${note("e4f5a6b", "general-purpose", 3, "31s · $0.05", 'Resume it with send_message({to: "e4f5a6b"}).')}`,
			{
				isError: true,
				details: run("e4f5a6b", "general-purpose", 3, {
					status: "failed",
					endedAt: at(34),
					toolCalls: 3,
					cost: 0.05,
					error: OVERLOADED,
				}),
				durationMs: 31_000,
			},
		),
		assistant(at(58), [script]),
		toolResult(
			at(96),
			script,
			[
				text("Script completed\nWall time 34.1 seconds\nOutput:\n"),
				text('["fulfilled","fulfilled","fulfilled","fulfilled","rejected","fulfilled"]'),
			],
			{ nestedCalls: { calls: traced, complete: true }, durationMs: 34_100 },
		),
		assistant(at(148), [message, notes, compare, issues]),
		toolResult(
			at(171),
			message,
			`${ENV_REPORT}\n\n${note("a1b2c3d", "explore", 2, "21s · $0.02", written("a1b2c3d"))}`,
			{
				details: run("a1b2c3d", "explore", 150, { endedAt: at(171), toolCalls: 2, cost: 0.02 }),
				durationMs: 21_300,
			},
		),
	];
	const rest = GOING.map(({ call, id, type, from, toolCalls, cost }, index) =>
		toolResult(at(214 + index * 4), call, `${REPORTS[id]}\n\n${note(id, type, toolCalls + 2, "22s", written(id))}`, {
			details: run(id, type, from, { endedAt: at(214 + index * 4), toolCalls: toolCalls + 2, cost }),
			durationMs: 22_000 + index * 4000,
		}),
	);
	const answer = assistant(at(228), [
		text(
			"The config comes from four sources, read by `loadConfig` in `src/config/load.ts`; a later one wins. Two things to fix: the cache folder ignores `--config-dir`, and the parser's tests never ran to the end because the subagent that reviewed them failed. I can run that one again.",
		),
	]);
	return snapshot(
		name,
		entries(...first, ...(going ? [] : [...rest, answer])),
		{ subagents: subagents(going), activity: activity({ running: going }) },
		{
			toolCalls: going
				? GOING.map(({ call, id, type, from, toolCalls, cost, lastAction }) => ({
						toolCallId: call.id,
						toolName: call.name,
						args: call.arguments,
						partialResult: {
							content: [text(lastAction)],
							details: run(id, type, from, { status: "running", toolCalls, cost, lastAction }),
						},
						parentToolCallId: undefined,
						startedAt: at(from),
					}))
				: [],
		},
	);
}

/** The Steps pane's target for the fixtures' run: its first step is the first call. */
export const RUN = `main ${find.id}`;

const rg = toolCall("toolu_01RgLoadConfig000000000008", "bash", { command: 'rg -n "loadConfig|readConfig" src' });
const read = toolCall("toolu_01ReadLoadTs0000000000009", "read", { path: "src/config/load.ts" });
const prompt = (call: typeof find) => user(at(3), String(call.arguments.prompt));

/** The conversation of a subagent that finished, as the host reads it from its file. */
export function finishedSnapshot(name: string): SessionSnapshot {
	return snapshot(
		name,
		entries(
			prompt(find),
			assistant(at(4), [thinking("A loader is usually named loadConfig or readConfig. I'll search for both."), rg]),
			toolResult(
				at(7),
				rg,
				"src/config/load.ts:14:export function loadConfig(flags: Flags): Config {\nsrc/cli.ts:41:\tconst config = loadConfig(flags);\nsrc/server/reload.ts:17:\t\tapply(loadConfig(flags));\n",
				{ durationMs: 38 },
			),
			assistant(at(8), [read]),
			toolResult(
				at(9),
				read,
				'export function loadConfig(flags: Flags): Config {\n\tconst sources = [defaults(), userFile(), projectFile(), fromEnv("WEBSHOP_")];\n\treturn sources.reduce(merge, {});\n}\n',
				{ durationMs: 2 },
			),
			assistant(at(40), [text(FIND_REPORT)]),
		),
		{},
		{ conversation: "agent:a1b2c3d", live: false },
	);
}

/** The conversation of a subagent whose model failed after one call. */
export function failedSnapshot(name: string): SessionSnapshot {
	const run = toolCall("toolu_01RunParserTests000000010", "bash", { command: "npm test -- parser" });
	return snapshot(
		name,
		entries(
			prompt(tests),
			assistant(at(4), [run]),
			toolResult(at(22), run, "✔ 39 passed\n✖ parses nested quotes\n✖ keeps the last token\n\n2 failed\n", {
				durationMs: 17_400,
			}),
			assistant(
				at(23),
				[text("The suite has 41 tests and 2 fail: `parses nested quotes` and `keeps the last token`.")],
				{
					stopReason: "error",
					errorMessage: "529 overloaded",
				},
			),
		),
		{},
		{ conversation: "agent:e4f5a6b", live: false },
	);
}

/** The conversation of a subagent at work: a command of its own runs. */
export function runningSnapshot(name: string): SessionSnapshot {
	const log = toolCall("toolu_01ReadChangelog0000000011", "read", { path: "CHANGELOG.md" });
	const tags = toolCall("toolu_01ListTags00000000000012", "bash", {
		command: "git tag --sort=-creatordate | head -20",
	});
	return snapshot(
		name,
		entries(
			user(at(192), String(notes.arguments.prompt)),
			assistant(at(193), [log]),
			toolResult(
				at(194),
				log,
				"# Changelog\n\n## 2.9.0\n\n- Reload the config on SIGHUP.\n\n## 2.6.0\n\n- Read webshop.config.json from the project.\n",
				{ durationMs: 3 },
			),
			assistant(at(200), [thinking("The changelog names versions. The tags will tell me when each was cut."), tags]),
		),
		{ activity: activity({ running: true }), model: OTHER_MODEL },
		{
			conversation: "agent:c7d8e9f",
			toolCalls: [
				{
					toolCallId: tags.id,
					toolName: tags.name,
					args: tags.arguments,
					partialResult: { content: [text("v2.9.0\nv2.8.2\nv2.8.1\n")], details: {} },
					parentToolCallId: undefined,
					startedAt: at(203),
				},
			],
		},
	);
}
