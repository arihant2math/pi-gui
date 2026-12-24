// Builds pi's runtime for a host: the factory pi runs for the first session and again for every session that replaces
// it (a fork, a switch, an import), and the session the host starts with.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
	type AgentSessionRuntime,
	type CreateAgentSessionRuntimeFactory,
	createAgentSessionFromServices,
	createAgentSessionRuntime,
	createAgentSessionServices,
	type InlineExtension,
	resolveCliModel,
	resolveModelScopeWithDiagnostics,
	SessionManager,
	SettingsManager,
} from "@earendil-works/pi-coding-agent";
import type { HostStart, SubagentStart } from "../protocol/host.ts";
import { lockedExtensions } from "./extensions/index.ts";
import { scriptedModel } from "./faux.ts";
import type { Trust } from "./trust.ts";

/** What a host fixes for all of its sessions. */
export interface RuntimeOptions {
	agentDir: string;
	trust: Trust;
	/** The host's own extensions, loaded beside pi's built-in ones and the allowed packages. */
	extensions: InlineExtension[];
}

/** pi's settings for a folder, with the folder's own settings only if it is trusted. */
function settingsFor(cwd: string, { agentDir, trust }: RuntimeOptions): SettingsManager {
	const settings = SettingsManager.create(cwd, agentDir, { projectTrusted: false });
	settings.setProjectTrusted(trust.decided(cwd) === true);
	return settings;
}

/** Where pi keeps the sessions of `cwd` when not in its default place. */
function sessionDir(cwd: string, options: RuntimeOptions): string | undefined {
	return process.env.PI_CODING_AGENT_SESSION_DIR || settingsFor(cwd, options).getSessionDir();
}

/** What the person chose for a new session before it existed. */
type Chosen = Pick<Extract<HostStart, { kind: "new" }>, "model" | "thinkingLevel">;

/**
 * A subagent's sessions get what its start names, as pi's command line would give it: prompts, model, tools. `chosen`
 * holds for the first session alone: one that replaces it starts as pi starts any.
 */
function factory(options: RuntimeOptions, subagent?: SubagentStart, chosen?: Chosen): CreateAgentSessionRuntimeFactory {
	return async ({ cwd, agentDir, sessionManager, sessionStartEvent }) => {
		const picked = chosen;
		chosen = undefined;
		// The one seam the tests have into the product: with `PI_GUI_FAUX` set, a scripted model answers (faux.ts).
		const scripted = scriptedModel(subagent !== undefined);
		const settings = settingsFor(cwd, options);
		const extensions = [...(scripted ? [scripted.extension] : []), ...options.extensions];
		const services = await createAgentSessionServices({
			cwd,
			agentDir,
			settingsManager: settings,
			modelRuntimeSignal: AbortSignal.timeout(15_000),
			resourceLoaderOptions: {
				...(await lockedExtensions(cwd, agentDir, settings, extensions)),
				...(subagent && { appendSystemPrompt: subagent.appendSystemPrompt }),
			},
		});
		const { settingsManager, modelRuntime, resourceLoader } = services;
		const loaded = resourceLoader.getExtensions();
		const diagnostics = [
			...services.diagnostics,
			...settingsManager.drainErrors().map(({ scope, error }) => ({
				type: "warning" as const,
				message: `Could not read the ${scope} settings: ${error.message}`,
			})),
			...loaded.errors.map(({ path, error }) => ({
				type: "error" as const,
				message: `Failed to load extension "${path}": ${error}`,
			})),
			...(loaded.warnings ?? []).map(({ path, warning }) => ({
				type: "warning" as const,
				message: `Extension package "${path}": ${warning}`,
			})),
		];

		// The models `enabledModels` names, as pi's command line resolves them: they are what model cycling goes
		// through, and a new session starts on the saved default if it is among them, else on the first.
		const patterns = settingsManager.getEnabledModels();
		const scope = patterns?.length
			? await resolveModelScopeWithDiagnostics(patterns, modelRuntime, { signal: AbortSignal.timeout(15_000) })
			: { scopedModels: [], diagnostics: [] };
		diagnostics.push(...scope.diagnostics);
		const isNew = sessionManager.buildSessionContext().messages.length === 0;
		const listed = (provider: string | undefined, id: string | undefined) =>
			scope.scopedModels.find(({ model }) => model.provider === provider && model.id === id);
		const saved = listed(settingsManager.getDefaultProvider(), settingsManager.getDefaultModel());
		const first = isNew ? (saved ?? scope.scopedModels[0]) : undefined;

		const named = subagent?.model ? resolveCliModel({ cliModel: subagent.model, modelRuntime }) : undefined;
		if (named?.error) throw new Error(named.error);

		// The person's model thinks at the level its entry in the list pins, unless they chose a level too.
		const wanted = picked?.model;
		const own = wanted && {
			model: modelRuntime.getModel(wanted.provider, wanted.id),
			thinkingLevel: listed(wanted.provider, wanted.id)?.thinkingLevel,
		};
		if (wanted && !own?.model) throw new Error(`There is no model ${wanted.provider}/${wanted.id}.`);

		const created = await createAgentSessionFromServices({
			services,
			sessionManager,
			sessionStartEvent,
			model: scripted?.model ?? named?.model ?? own?.model ?? first?.model,
			thinkingLevel:
				subagent?.thinking ?? named?.thinkingLevel ?? picked?.thinkingLevel ?? (own ?? first)?.thinkingLevel,
			scopedModels: scope.scopedModels,
			// An allowlist that names nothing leaves no tools at all.
			tools: subagent?.tools?.length ? subagent.tools : undefined,
			noTools: subagent?.tools?.length === 0 ? "all" : undefined,
			excludeTools: subagent?.excludeTools,
		});
		if (created.modelFallbackMessage) diagnostics.push({ type: "warning", message: created.modelFallbackMessage });
		return { ...created, services, diagnostics };
	};
}

/** The session of a file, run in this process's folder when the folder it was made in is gone. */
function openSession(file: string, options: RuntimeOptions): SessionManager {
	const dir = sessionDir(process.cwd(), options);
	const sessionManager = SessionManager.open(file, dir);
	return existsSync(sessionManager.getCwd()) ? sessionManager : SessionManager.open(file, dir, process.cwd());
}

/**
 * Import a session into another folder than its own. pi would take the folder for this once and leave the gone one in
 * the file, so the next opening would run somewhere else again: pi gets a copy that names the new folder.
 */
async function importInto(cwd: string, path: string, runtime: AgentSessionRuntime): Promise<void> {
	const content = readFileSync(path);
	const end = content.indexOf(10);
	const header = JSON.parse(content.toString("utf8", 0, end === -1 ? content.length : end));
	const dir = mkdtempSync(join(tmpdir(), "pi-gui-import-"));
	try {
		const copy = join(dir, basename(path));
		const rest = end === -1 ? Buffer.alloc(0) : content.subarray(end + 1);
		writeFileSync(copy, Buffer.concat([Buffer.from(`${JSON.stringify({ ...header, cwd })}\n`), rest]));
		await runtime.importFromJsonl(copy);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** pi's runtime, holding the session `start` asks for. */
export async function createRuntime(start: HostStart, options: RuntimeOptions): Promise<AgentSessionRuntime> {
	const create = factory(options);
	const { agentDir } = options;
	switch (start.kind) {
		case "new": {
			const sessionManager = SessionManager.create(start.cwd, sessionDir(start.cwd, options));
			return createAgentSessionRuntime(factory(options, undefined, start), {
				cwd: start.cwd,
				agentDir,
				sessionManager,
			});
		}
		case "open": {
			const sessionManager = openSession(start.file, options);
			return createAgentSessionRuntime(create, { cwd: sessionManager.getCwd(), agentDir, sessionManager });
		}
		case "fork": {
			// As pi's own fork makes the session; the file it comes from is only read.
			const { file, cwd, leafId } = start;
			const dir = sessionDir(cwd, options);
			const sessionManager = leafId === null ? SessionManager.create(cwd, dir) : SessionManager.open(file, dir, cwd);
			if (leafId === null) sessionManager.newSession({ parentSession: file });
			else sessionManager.createBranchedSession(leafId);
			return createAgentSessionRuntime(create, {
				cwd,
				agentDir,
				sessionManager,
				sessionStartEvent: { type: "session_start", reason: "fork", previousSessionFile: file },
			});
		}
		case "subagent": {
			// Its file is found by path, not by id and folder: the folder may have changed since (a removed worktree).
			const sessionManager = start.file
				? SessionManager.open(start.file, start.sessionDir, start.cwd)
				: SessionManager.create(start.cwd, start.sessionDir, { id: start.id });
			return createAgentSessionRuntime(factory(options, start), { cwd: start.cwd, agentDir, sessionManager });
		}
		case "import": {
			// pi imports into a running session's folder and replaces that session, so one that is never used comes first.
			const cwd = start.cwd ?? process.cwd();
			const sessionManager = SessionManager.create(cwd, sessionDir(cwd, options));
			const runtime = await createAgentSessionRuntime(create, { cwd, agentDir, sessionManager });
			if (start.cwd === undefined) await runtime.importFromJsonl(start.path);
			else await importInto(start.cwd, start.path, runtime);
			return runtime;
		}
	}
}
