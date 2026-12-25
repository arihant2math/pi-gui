// The `codemode` tool: scripts run in a persistent Node kernel instead of pi's fresh QuickJS sandbox, and the kernel
// runs on a pty the person watches in the Kernel pane, where each script is echoed as it starts. Everything the
// model sees but the description (the catalog of nested tools, namespaces, `codemode.mode`, the declared tools'
// "Codemode:" notes, the script globals, the result format) comes from or matches pi's built-in tool; only the
// runtime differs, plus `background()` and friends. Ported from the owner's pip/codemode/index.ts: the status line
// became `state.kernel`, and a call to a tool of an MCP server still connecting waits for it, as pi's tool does.

import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { findToolNamed, pendingNamespaceOf } from "@earendil-works/pi-codemode";
import {
	DISCOVERY_GLOBALS,
	type DiscoveryCatalog,
	type DiscoveryGlobal,
	discover,
	namedNamespaces,
} from "@earendil-works/pi-codemode/discovery";
import { parseCodemodeSource } from "@earendil-works/pi-codemode/source";
import type {
	AgentToolResult,
	ExtensionAPI,
	ExtensionContext,
	ExtensionToolContext,
	PendingNamespace,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { createCodemodeExtension, getDocsPath } from "@earendil-works/pi-coding-agent";
import type { Feature, HostContext } from "../../feature.ts";
import { Catalog, callableTools } from "./catalog.ts";
import { Display } from "./display.ts";
import { type ContentItem, DEFAULT_MAX_OUTPUT_TOKENS, finishOutput, layoutOutput } from "./format.ts";
import { type CellResult, Kernel, type TaskReport } from "./kernel.ts";
import type { Owner, RpcMethod } from "./protocol.ts";

const STORE_ENTRY_TYPE = "codemode-store";
const MESSAGE_TYPE = "codemode-task";
/** How long a script runs before it moves to the background, unless `timeout_ms` says otherwise. */
const DEFAULT_TIMEOUT_MS = 30_000;
/** Tasks that finish this close together are reported in one message. */
const REPORT_BATCH_MS = 500;
/** How long a print or json run stays open for its background tasks once the agent has nothing left to do. */
const SETTLE_WAIT_MS = Number(process.env.PI_BACKGROUND_TIME_LIMIT_MS) || 30 * 60_000;
/** What tasks are doing is told to the page at most this often. */
const ACTIVITY_THROTTLE_MS = 100;
/** How long a call, or a lookup, waits for the tools of an MCP server that is still connecting. */
const PENDING_WAIT_MS = 60_000;
/** Tools a missing tool's error lists of its namespace. */
const MISSING_TOOL_LIST = 10;
const ACTIVITY_PREVIEW_CHARS = 80;
const TASK_OUTPUT_TOKENS = 4_000;
const ARGS_PREVIEW_CHARS = 200;
const MODEL_TYPES = new Set(["chat", "image", "classifier"]);
/** `models.classify()` and `models.generateImages()` calls of one script that run at once; more wait. */
const MAX_MODEL_CALLS = 4;

/** The built-in's description says the same of `tools`, `api()`, and the other globals, for its sandbox. */
const DESCRIPTION = `Run TypeScript that calls other tools. The input is raw source (not JSON, no code fence), run as an ES module in a persistent Node process: top-level \`await\` and \`return\` work, and so do imports, the file system, network, and timers.
- \`await tools.<name>({ ...args })\` calls a tool: the tools you are offered, and the tools and namespaces in the \`codemode\` section. It resolves to a string, or an object if the tool's declaration says so, and rejects with an Error on failure. A tool whose declaration returns an object resolves on failure too when it returned that object; check its fields.
- Before first use, \`return await api(...)\` shows APIs: a namespace (signatures, or its tool names when it is large), tools by name (with their whole documentation), or \`{ query: "what you want to do", namespace? }\` to search. Ask for everything you need in one call; "…" marks text cut short.
- Only what you \`return\`, \`text()\`, or print comes back, so filter, join and count inside the script. Also: \`image(pathOrDataUrlOrImageBlock)\`, \`exit()\`, \`store(key, value)\`/\`load(key)\` across calls, and \`models\` for classifiers and image generation, described under Models in ${join(getDocsPath(), "codemode.md")}.
- Optional first line: \`// @options: {"max_output_tokens": 10000, "timeout_ms": 30000}\`. A script still running at \`timeout_ms\` keeps running as background task \`cell<N>\`.
- \`export\`ed names become globals for later scripts, and anything left running keeps running, until a crash, \`process.exit()\`, or \`/codemode-reset\` restarts the process.
- \`background(name, (signal) => work)\` runs work as a task and messages you when it settles; \`tasks()\` lists tasks, \`cancel(name)\` aborts one.`;

const BACKGROUND_GUIDELINE =
	"For long work you don't need to wait on (builds, servers), make the tool call in codemode as background(name, () => tools.bash({...})), then keep working or end your turn. A message arrives when it finishes, so don't sleep or poll for it.";

/** The built-in codemode tool definition, captured by running its extension factory against a stand-in API. */
function builtinCodemode(pi: ExtensionAPI): ToolDefinition {
	let definition: ToolDefinition | undefined;
	const capture = new Proxy(pi, {
		get(target, key) {
			if (key === "registerTool") {
				return (tool: ToolDefinition) => {
					definition = tool;
				};
			}
			const value = Reflect.get(target, key);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
	createCodemodeExtension()(capture);
	if (!definition) throw new Error("pi's codemode extension did not register a tool");
	return definition;
}

/** A call a script made, as the summary of its failure names it. pi itself keeps the calls the page shows. */
interface MadeCall {
	name: string;
	status: "running" | "ok" | "error" | "cancelled";
}

function preview(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/** A call's arguments in a few words for the person: the first that is text (a command, a description), else all as JSON. */
function sayArgs(args: unknown): string {
	const first =
		typeof args === "object" && args !== null
			? Object.values(args).find((value) => typeof value === "string")
			: undefined;
	return first ?? previewArgs(args);
}

function previewArgs(args: unknown): string {
	try {
		return preview(JSON.stringify(args) ?? "", ARGS_PREVIEW_CHARS);
	} catch {
		return "";
	}
}

function textOf(result: AgentToolResult<unknown>): string {
	return (result.content ?? []).flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
}

function withoutHeaders<T>(model: T): T {
	if (typeof model !== "object" || model === null) return model;
	const { headers: _headers, ...rest } = model as T & { headers?: unknown };
	return rest as T;
}

/** The options a script gave `models.generateImages()`. Others throw, so neither a typo nor an `apiKey` passes silently. */
function imagesOptions(given: unknown): { aspectRatio?: string; size?: string } {
	const fail = (problem: string) =>
		new Error(`models.generateImages() ${problem}. Expected options: { aspectRatio?, size? }.`);
	if (given === undefined || given === null) return {};
	if (typeof given !== "object" || Array.isArray(given)) throw fail("expects an options object as its third argument");
	for (const [key, value] of Object.entries(given)) {
		if (key !== "aspectRatio" && key !== "size") throw fail(`does not accept options.${key}`);
		if (value !== undefined && (typeof value !== "string" || value.trim() === ""))
			throw fail(`options.${key} must be a non-empty string`);
	}
	return given;
}

type Limiter = <T>(run: () => Promise<T>) => Promise<T>;

/** Runs at most `limit` calls at once, in call order. */
function createLimiter(limit: number): Limiter {
	let free = limit;
	const waiting: (() => void)[] = [];
	return async (run) => {
		if (free > 0) free--;
		else await new Promise<void>((resolve) => waiting.push(resolve));
		try {
			return await run();
		} finally {
			// The next in line takes this call's place.
			const next = waiting.shift();
			if (next) next();
			else free++;
		}
	};
}

/** `load()` values: the branch's `codemode-store` entries applied from the root, as pi's codemode reads them. */
function readStore(ctx: ExtensionContext): Record<string, unknown> {
	const store = new Map<string, unknown>();
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type !== "custom" || entry.customType !== STORE_ENTRY_TYPE) continue;
		const data = entry.data as { set?: Record<string, unknown>; delete?: string[] } | undefined;
		if (!data || typeof data.set !== "object" || !Array.isArray(data.delete)) continue;
		for (const key of data.delete) store.delete(key);
		for (const [key, value] of Object.entries(data.set)) store.set(key, value);
	}
	return Object.fromEntries(store);
}

/**
 * Waits for the tools of a namespace that is still connecting, `PENDING_WAIT_MS` at most. Answers why they did not
 * come, if they did not. Rejects when `signal` aborts.
 */
async function awaitNamespace(entry: PendingNamespace, signal: AbortSignal): Promise<string | undefined> {
	const settled = new AbortController();
	const late = sleep(PENDING_WAIT_MS, "is still connecting after a minute", {
		signal: AbortSignal.any([signal, settled.signal]),
	});
	const ready = entry.ready.then(
		() => undefined,
		(error: unknown) => `failed to connect: ${error instanceof Error ? error.message : String(error)}`,
	);
	return Promise.race([ready, late]).finally(() => settled.abort());
}

function age(startedAt: number): string {
	const seconds = Math.round((Date.now() - startedAt) / 1000);
	return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, "0")}s`;
}

function callSummary(calls: MadeCall[]): string {
	if (calls.length === 0) return "No tool calls were made.";
	return `Tool calls made before the failure (they are not undone): ${calls.map((call) => `${call.name} (${call.status})`).join(", ")}`;
}

function formatReport(report: TaskReport): ContentItem[] {
	const verb = { ok: "finished", error: "failed", cancelled: "was cancelled", killed: "was lost" }[report.status];
	const lines = [`Background task \`${report.name}\` ${verb} after ${(report.durationMs / 1000).toFixed(1)} seconds.`];
	if (report.value !== undefined) lines.push(`Value:\n${report.value}`);
	if (report.error !== undefined) lines.push(`Error:\n${report.error}`);
	const output = layoutOutput(report.output);
	if (output.length > 0) lines.push("Output:");
	return finishOutput([{ type: "text", text: lines.join("\n") }, ...output], TASK_OUTPUT_TOKENS).items;
}

/** What the page reaches of a session's kernel. */
interface Shell {
	/** What the person typed into the terminal. */
	write(data: string): void;
	resize(cols: number, rows: number): void;
	/** Kill the process. Answers false when none runs. */
	reset(reason: string): boolean;
	/** Cancel a background task for the person. Answers false when no such task runs. */
	cancel(name: string): boolean;
}

/** Registers the tool and its commands for one session, and answers what the page reaches of its kernel. */
function extension(pi: ExtensionAPI, host: HostContext, display: Display): Shell {
	const builtin = builtinCodemode(pi);
	let kernel: Kernel | undefined;
	/** Each script's context by its cell: its calls, and those of the tasks it started, show under its card. */
	const contexts = new Map<number, ExtensionToolContext>();
	/** The latest script's, for a call that is no script's: a typed line's, or its tasks'. */
	let toolContext: ExtensionToolContext | undefined;
	let context: ExtensionContext | undefined;
	let size: { cols: number; rows: number } | undefined;
	let pendingReports: TaskReport[] = [];
	let reportTimer: NodeJS.Timeout | undefined;
	/** Set while a run is held open for its background tasks; see `agent_before_settle`. */
	let wake: (() => void) | undefined;
	let activityTimer: NodeJS.Timeout | undefined;
	/** What each background task's tool call last reported, most recent last. */
	const activity = new Map<string, string>();
	const cancelledByUser = new Set<string>();
	let shuttingDown = false;
	let storeWrites: { set: Record<string, unknown>; delete: Set<string> } = { set: {}, delete: new Set() };
	/** The calls of the scripts still running in the foreground, by cell. */
	const cellCalls = new Map<number, MadeCall[]>();
	/** What holds each script's model calls to `MAX_MODEL_CALLS`, by its cell: those of the tasks it started count too. */
	const modelLimits = new Map<number | undefined, Limiter>();

	const catalog = (ctx: ExtensionToolContext) => {
		const tools = pi.getAllTools();
		return new Catalog(ctx.tools, {
			guidelines: (name) => tools.find((tool) => tool.name === name)?.promptGuidelines ?? [],
			namespace: (name) => tools.find((tool) => tool.name === name)?.namespace,
		});
	};

	const flushStore = () => {
		if (Object.keys(storeWrites.set).length === 0 && storeWrites.delete.size === 0) return;
		pi.appendEntry(STORE_ENTRY_TYPE, { set: storeWrites.set, delete: [...storeWrites.delete] });
		storeWrites = { set: {}, delete: new Set() };
	};

	/** Lists a call with its script's, if `owner` is a script still in the foreground, and answers the way to say how it ended. */
	const track = (owner: Owner, name: string) => {
		const call: MadeCall = { name, status: "running" };
		if (owner.kind === "cell") cellCalls.get(owner.cell)?.push(call);
		return (status: MadeCall["status"]) => {
			call.status = status;
		};
	};

	const callModel = async (
		ctx: ExtensionToolContext,
		name: string,
		args: unknown[],
		owner: Owner,
		signal: AbortSignal,
	) => {
		const registry = ctx.modelRegistry;
		const type = (value: unknown) => {
			if (typeof value === "string" && MODEL_TYPES.has(value)) return value as "chat" | "image" | "classifier";
			throw new Error(`Unknown model type ${JSON.stringify(value)}. Use "chat", "image", or "classifier".`);
		};
		const provider = (value: unknown) => (typeof value === "string" ? value : undefined);
		switch (name) {
			case "getModelsOfType":
				return registry.getModelsOfType(type(args[0]), provider(args[1])).map(withoutHeaders);
			case "getAvailableOfType":
				return (await registry.getAvailableOfType(type(args[0]), provider(args[1]), { signal })).map(
					withoutHeaders,
				);
			case "getModelOfType": {
				if (typeof args[1] !== "string" || typeof args[2] !== "string")
					throw new Error("models.getModelOfType(type, provider, id) expects three strings");
				return withoutHeaders(registry.getModelOfType(type(args[0]), args[1], args[2]));
			}
			case "classify":
			case "generateImages": {
				const kind = name === "classify" ? "classifier" : "image";
				const given = args[0] as { provider?: unknown; id?: unknown } | undefined;
				if (typeof given?.provider !== "string" || typeof given.id !== "string") {
					throw new Error(
						`models.${name}() expects a ${kind} model as its first argument. List them with models.getAvailableOfType("${kind}").`,
					);
				}
				// Resolve by provider and id only, so a script-supplied baseUrl or headers never receive credentials.
				const model = registry.getModelOfType(kind, given.provider, given.id);
				if (!model)
					throw new Error(
						`Unknown ${kind} model "${given.provider}/${given.id}". List them with models.getAvailableOfType("${kind}").`,
					);
				const options = name === "generateImages" ? imagesOptions(args[2]) : {};
				const cell = owner.kind === "none" ? undefined : owner.cell;
				const limit = modelLimits.get(cell) ?? createLimiter(MAX_MODEL_CALLS);
				modelLimits.set(cell, limit);
				const done = track(owner, `models.${name}`);
				const result = await limit(async () =>
					name === "classify"
						? registry.classify(model as never, args[1] as never, { signal })
						: registry.generateImages(model as never, args[1] as never, { ...options, signal }),
				);
				const { stopReason, usage } = result;
				done(stopReason === "stop" ? "ok" : stopReason === "aborted" ? "cancelled" : "error");
				// An entry of its own, not the tool result's `usage`: a background task's call outlives that result.
				if (usage) pi.appendUsage({ kind, provider: model.provider, model: model.id, usage });
				return result;
			}
		}
		throw new Error(`models.${name} is not a function`);
	};

	/** The catalog lookups answer from: the tools there are, and the namespaces still connecting marked as such. */
	const discovery = (ctx: ExtensionToolContext): DiscoveryCatalog => {
		const { tools, namespaces } = catalog(ctx).discovery();
		const pending = pi.getPendingNamespaces().map(({ namespace }) => ({ ...namespace, pending: true }));
		return {
			tools,
			namespaces: [...namespaces.filter((known) => !pending.some(({ name }) => name === known.name)), ...pending],
		};
	};

	/** Answers `api()` and the older lookups. One that names a namespace still connecting waits for it first. */
	const lookUp = async (ctx: ExtensionToolContext, method: DiscoveryGlobal, args: unknown[], signal: AbortSignal) => {
		const named = namedNamespaces(discovery(ctx), method, args).flatMap(({ name, pending }) =>
			pending ? [name] : [],
		);
		const waited = pi.getPendingNamespaces().filter(({ namespace }) => named.includes(namespace.name));
		await Promise.all(waited.map((entry) => awaitNamespace(entry, signal)));
		return discover(discovery(ctx), method, args);
	};

	/**
	 * The tool `name` names. One under a namespace that is still connecting, an MCP server's on its first connect, is
	 * waited for; when it does not come, the error says whether the namespace failed, is still connecting, or has no
	 * such tool, in the words of pi's own codemode.
	 */
	const findTool = async (ctx: ExtensionToolContext, name: unknown, signal: AbortSignal) => {
		if (typeof name !== "string") throw new Error(`Unknown tool ${JSON.stringify(name)}. Find tools with api().`);
		const known = findToolNamed(callableTools(ctx.tools), name);
		if (known) return known;
		const pending = pi.getPendingNamespaces();
		const namespace = pendingNamespaceOf(
			name,
			pending.map((entry) => entry.namespace.name),
		);
		const entry = pending.find((each) => each.namespace.name === namespace);
		if (!entry) throw new Error(`Unknown tool ${JSON.stringify(name)}. Find tools with api().`);
		const failure = await awaitNamespace(entry, signal);
		const arrived = callableTools(ctx.tools).filter((tool) => tool.name.startsWith(`${namespace}__`));
		const tool = findToolNamed(arrived, name);
		if (tool) return tool;
		const names = arrived.map((each) => each.name);
		const listed = names.slice(0, MISSING_TOOL_LIST).join(", ") + (names.length > MISSING_TOOL_LIST ? ", ..." : "");
		const why = failure ?? (names.length === 0 ? "has no tools" : `has no such tool. Its tools: ${listed}`);
		throw new Error(`Tool "${name}" is not available: ${namespace} ${why}`);
	};

	const rpc = async (method: RpcMethod, args: unknown, owner: Owner, signal: AbortSignal): Promise<unknown> => {
		const cell = owner.kind === "none" ? undefined : owner.cell;
		const ctx = (cell === undefined ? undefined : contexts.get(cell)) ?? toolContext;
		if (!ctx) throw new Error("No session context yet");
		if (method.startsWith("models."))
			return callModel(ctx, method.slice("models.".length), args as unknown[], owner, signal);
		if ((DISCOVERY_GLOBALS as readonly string[]).includes(method))
			return lookUp(ctx, method as DiscoveryGlobal, args as unknown[], signal);

		const { name, args: toolArgs } = (args ?? {}) as { name?: unknown; args?: unknown };
		const tool = await findTool(ctx, name, signal);
		const done = track(owner, tool.name);
		note(owner, `${tool.name} ${sayArgs(toolArgs)}`);
		const outcome = await ctx.executeTool(tool.name, toolArgs ?? {}, {
			signal,
			onUpdate(partial) {
				const last = textOf(partial).trimEnd().split("\n").at(-1);
				if (last) note(owner, `${tool.name}: ${last}`);
			},
		});
		const { result } = outcome;
		done(!outcome.isError ? "ok" : signal.aborted ? "cancelled" : "error");
		if (method === "callToolRaw") {
			return {
				content: result.content,
				isError: outcome.isError,
				...(result.structuredContent === undefined ? {} : { structuredContent: result.structuredContent }),
			};
		}
		if (tool.outputSchema && result.structuredContent !== undefined) return result.structuredContent;
		const text = textOf(result);
		if (outcome.isError) throw new Error(text || `Tool "${tool.name}" failed`);
		return text;
	};

	const takeReports = () => {
		clearTimeout(reportTimer);
		reportTimer = undefined;
		const reports = pendingReports;
		pendingReports = [];
		if (reports.length === 0) return undefined;
		return {
			customType: MESSAGE_TYPE,
			content: reports.flatMap(formatReport),
			display: true,
			details: { tasks: reports.map(({ name, status, durationMs }) => ({ name, status, durationMs })) },
		};
	};

	const flushReports = () => {
		const message = takeReports();
		if (message) pi.sendMessage(message, { triggerTurn: true, deliverAs: "steer" });
	};

	/** Tell the page whether the kernel runs, and its background tasks with what each is doing. */
	const publish = () => {
		clearTimeout(activityTimer);
		activityTimer = undefined;
		const tasks = kernel?.tasks ?? [];
		for (const name of activity.keys()) if (!tasks.some((task) => task.name === name)) activity.delete(name);
		host.patchState({
			kernel: {
				running: kernel?.alive ?? false,
				tasks: tasks.map((task) => ({ ...task, activity: activity.get(task.name) })),
			},
		});
	};

	/** Record what a background task is doing, for the Kernel pane and /bg. */
	const note = (owner: Owner, text: string) => {
		const task = kernel?.taskOf(owner);
		if (task === undefined) return;
		activity.delete(task);
		activity.set(task, preview(text.replace(/\s+/g, " "), ACTIVITY_PREVIEW_CHARS));
		activityTimer ??= setTimeout(publish, ACTIVITY_THROTTLE_MS);
	};

	/**
	 * Run a line the person typed as the next cell, or the lines they pasted, which the terminal has not shown yet.
	 * What it gives is the terminal's alone; the agent hears of it only if it runs past the timeout and so becomes a
	 * background task, as any script does.
	 */
	const runTyped = (code: string, pasted = false) => {
		if (!kernel || !context) return;
		flushStore();
		void kernel
			.run(code, {
				typed: true,
				timeoutMs: DEFAULT_TIMEOUT_MS,
				catalog: toolContext ? catalog(toolContext).all() : [],
				store: readStore(context),
				...(pasted ? { echo: (cell: number) => display.echo(cell, code) } : {}),
			})
			.then(flushStore, () => {});
	};

	const getKernel = (cwd: string) => {
		if (kernel) return kernel;
		// What still reaches this instance after its session ended would start a kernel nothing ever stops.
		if (shuttingDown) throw new Error("The session ended, and its kernel with it");
		kernel = new Kernel({
			cwd,
			hooks: {
				rpc,
				onOutput: (data) => display.write(data),
				onLine: (code) => runTyped(code),
				onExit(reason) {
					contexts.clear();
					modelLimits.clear();
					display.ended(reason);
				},
				onTaskDone(report) {
					if (shuttingDown) return;
					flushStore();
					const byUser = cancelledByUser.delete(report.name) && report.status === "cancelled";
					pendingReports.push(byUser ? { ...report, error: "Cancelled by the user" } : report);
					if (wake) wake();
					else reportTimer ??= setTimeout(flushReports, REPORT_BATCH_MS);
				},
				onStoreWrite(key, value) {
					if (value === undefined) {
						delete storeWrites.set[key];
						storeWrites.delete.add(key);
					} else {
						storeWrites.set[key] = value;
						storeWrites.delete.delete(key);
					}
				},
				onChanged() {
					if (!shuttingDown) publish();
				},
			},
		});
		if (size) kernel.resize(size.cols, size.rows);
		return kernel;
	};

	/** Cancel a background task for the person; the agent is told who did. */
	const cancelTask = (name: string) => {
		if (!kernel?.cancel(name)) return false;
		cancelledByUser.add(name);
		return true;
	};

	const formatResult = (result: CellResult, calls: MadeCall[], startedAt: number, maxTokens: number) => {
		const failed = result.status === "error" || result.status === "aborted" || result.status === "killed";
		const items: ContentItem[] = [];
		const late = layoutOutput(result.lateOutput);
		if (late.length > 0)
			items.push({ type: "text", text: "[Printed by earlier scripts after they finished:]" }, ...late, {
				type: "text",
				text: "[This script:]",
			});
		items.push(...layoutOutput(result.output));
		if (result.status === "backgrounded") {
			items.push({
				type: "text",
				text: `[Still running; it continues as background task "${result.task}". A message arrives when it finishes, so don't sleep or poll for it; its exports become globals then. cancel("${result.task}") aborts its signal.]`,
			});
		} else if (failed) {
			const error =
				result.status === "aborted"
					? `Script aborted: ${result.error ?? "Execution aborted"}`
					: (result.error ?? "Script failed");
			items.push({ type: "text", text: `Script error:\n${error}\n\n${callSummary(calls)}` });
		}
		const { items: output, fullOutputPath } = finishOutput(items, maxTokens);
		const state =
			result.status === "backgrounded"
				? "Script moved to the background"
				: failed
					? "Script failed"
					: "Script completed";
		const header = `${state}\nWall time ${((performance.now() - startedAt) / 1000).toFixed(1)} seconds\nOutput:\n`;
		return {
			content: [{ type: "text" as const, text: header }, ...output],
			details: fullOutputPath ? { fullOutputPath } : {},
			...(failed ? { isError: true } : {}),
		};
	};

	const definition: ToolDefinition = {
		...builtin,
		description: DESCRIPTION,
		promptGuidelines: [...(builtin.promptGuidelines ?? []), BACKGROUND_GUIDELINE],
		// Always available, not just once an MCP server activates it.
		defaultActive: true,
		async execute(_toolCallId, params: { code: string }, signal, _onUpdate, ctx) {
			const startedAt = performance.now();
			const { code, options } = parseCodemodeSource(params.code);
			toolContext = ctx;
			flushStore();
			const calls: MadeCall[] = [];
			let cell: number | undefined;
			try {
				const result = await getKernel(ctx.cwd).run(code, {
					timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
					...(signal ? { signal } : {}),
					catalog: catalog(ctx).all(),
					store: readStore(ctx),
					onStart(started) {
						cell = started;
						contexts.set(started, ctx);
						cellCalls.set(started, calls);
					},
					echo: (started) => display.echo(started, code),
				});
				flushStore();
				if (result.status !== "backgrounded")
					for (const call of calls) if (call.status === "running") call.status = "cancelled";
				return formatResult(result, calls, startedAt, options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS);
			} finally {
				if (cell !== undefined) cellCalls.delete(cell);
			}
		},
	};
	pi.registerTool(definition);

	pi.registerCommand("codemode-reset", {
		description: "Reset the kernel: what its scripts kept is lost, and its background tasks stop",
		handler: async (_args, ctx) => {
			if (!kernel?.alive) return ctx.ui.notify("The kernel isn't running.", "info");
			kernel.kill("Kernel was reset with /codemode-reset");
			ctx.ui.notify("Kernel reset.", "info");
		},
	});

	pi.registerCommand("bg", {
		description: "List the background tasks and cancel one; /bg cancel <name> cancels it directly",
		handler: async (args, ctx) => {
			const cancel = (name: string) =>
				cancelTask(name)
					? ctx.ui.notify(`Cancelling ${name}`, "info")
					: ctx.ui.notify(`No running background task "${name}"`, "warning");
			const named = /^cancel\s+(.+)$/.exec(args.trim());
			if (named) return cancel(named[1]!);
			const tasks = kernel?.tasks ?? [];
			if (tasks.length === 0) return ctx.ui.notify("No background tasks", "info");
			const rows = tasks.map((task) =>
				[task.name, age(task.startedAt), ...(activity.has(task.name) ? [activity.get(task.name)] : [])].join(" · "),
			);
			if (!ctx.hasUI) return ctx.ui.notify(rows.join("\n"), "info");
			const picked = await ctx.ui.select("Background tasks (select one to cancel)", rows);
			if (picked !== undefined) cancel(tasks[rows.indexOf(picked)]!.name);
		},
	});

	pi.on("session_start", async (event, ctx) => {
		context = ctx;
		// Another session's kernel follows: what the last one showed is not this one's.
		if (event.reason !== "startup" && event.reason !== "reload") display.clear();
	});

	// A print or json run ends when the agent settles, taking the tasks still running with it. Hold the run
	// open until one reports, and hand the report over as the reason to continue.
	pi.on("agent_before_settle", async (event, ctx) => {
		if (ctx.mode === "tui" || ctx.mode === "rpc" || event.outcome === "aborted") return;
		if (pendingReports.length === 0 && kernel?.tasks.length) {
			await new Promise<void>((resolve) => {
				const limit = setTimeout(resolve, SETTLE_WAIT_MS);
				wake = () => {
					clearTimeout(limit);
					setTimeout(resolve, REPORT_BATCH_MS);
				};
			});
			wake = undefined;
		}
		const message = takeReports();
		if (message)
			return { entries: [...event.entries, { type: "custom_message" as const, ...message }], continue: true };
	});

	// The kernel doesn't follow /tree navigation, so say so instead of letting the model trust stale globals.
	pi.on("session_tree", async () => {
		if (!kernel?.alive) return;
		pi.sendMessage(
			{
				customType: MESSAGE_TYPE,
				content:
					"Note: the codemode kernel kept its globals and background tasks from before this /tree navigation; they may not match this branch. store() values do follow the branch. /codemode-reset clears the kernel.",
				display: true,
			},
			{ deliverAs: "nextTurn" },
		);
	});

	pi.on("session_shutdown", async (event) => {
		const reload = event.reason === "reload";
		wake?.();
		flushStore();
		const old = kernel;
		kernel = undefined;
		// The tasks a reload takes with the kernel are reported, below; any other end leaves no agent to tell.
		shuttingDown = !reload;
		old?.kill(reload ? "Kernel was stopped by a reload" : "Session ended");
		shuttingDown = true;
		// The session goes on after a reload, and its agent, told not to poll, waits to hear of every task.
		const message = takeReports();
		if (message && reload) pi.sendMessage(message, { deliverAs: "nextTurn" });
		toolContext = undefined;
		context = undefined;
		publish();
	});

	return {
		write(data) {
			if (!context) return;
			const running = getKernel(context.cwd);
			// Lines that come at once are a paste, and one script: the terminal would hand them over one by one, and
			// each would run as a script of its own, without the names the lines before it declared.
			const text = data.replace(/\r\n?/g, "\n");
			if (text.trim().includes("\n")) runTyped(text, true);
			else running.write(data);
		},
		resize(cols, rows) {
			size = { cols, rows };
			kernel?.resize(cols, rows);
		},
		reset(reason) {
			if (!kernel?.alive) return false;
			kernel.kill(reason);
			return true;
		},
		cancel: cancelTask,
	};
}

function create(): Feature {
	// pi makes the extension anew for every session of the host and every reload; the terminal's stream outlives
	// them, and so does its size, which the page says only when it changes.
	let shell: Shell | undefined;
	let display: Display | undefined;
	let size: { cols: number; rows: number } | undefined;
	return {
		name: "codemode",
		title: "Kernel",
		extension(host) {
			const shown = new Display((data, at) => host.emit({ type: "kernel_output", data, at }));
			display = shown;
			return (pi) => {
				shell = extension(pi, host, shown);
				if (size) shell.resize(size.cols, size.rows);
			};
		},
		methods: () => ({
			"session.kernelInput": ({ data }) => {
				shell?.write(data);
				return null;
			},
			"session.kernelResize": ({ cols, rows }) => {
				size = { cols, rows };
				shell?.resize(cols, rows);
				return null;
			},
			"session.kernelReset": () => {
				shell?.reset("Kernel was reset");
				return null;
			},
			"session.cancelTask": ({ name }) => {
				if (!shell?.cancel(name)) throw new Error("That task is no longer running.");
				return null;
			},
			"session.kernelReplay": () => display?.replay() ?? { data: "", end: 0 },
		}),
	};
}

/** The `codemode` tool on a kernel the person can watch, with its background tasks. */
export const codemode: Feature = create();
