// The server's own methods, one line of delegation each: the table the dispatcher answers from.

import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import { promisify } from "node:util";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { type ModelRuntime, SessionManager, VERSION } from "@earendil-works/pi-coding-agent";
import manifest from "../../package.json" with { type: "json" };
import { readMcpConfig, writeMcpServer } from "../host/mcp-config.ts";
import { writeSetting } from "../host/settings-file.ts";
import { appendSettled } from "../host/settled.ts";
import type { Trust } from "../host/trust.ts";
import type { RevisionRange } from "../protocol/changes.ts";
import type { Events } from "../protocol/methods.ts";
import type { McpExposure } from "../protocol/session.ts";
import type { Away } from "./away.ts";
import { readChangelog } from "./changelog.ts";
import { count, folder, type Handlers, optionalText, text } from "./dispatch.ts";
import { findFiles, listFolders, openFile, recentFolders } from "./files.ts";
import { readFiles, readPatch, readStack } from "./git/changes.ts";
import type { HostHandlers, Hosts } from "./hosts.ts";
import type { Logins } from "./logins.ts";
import { listModels, listProviders, readModelDefaults, saveDefaultModel } from "./models.ts";
import { makeKeybindings, readKeybindings } from "./pi-config.ts";
import type { Ptys } from "./ptys.ts";
import { listResources } from "./resources.ts";
import type { SessionIndex } from "./session-index.ts";
import { readSettings } from "./settings.ts";

/** What the handlers work on. */
export interface Parts {
	agentDir: string;
	launchFolder: string | undefined;
	index: SessionIndex;
	hosts: Hosts;
	runtime: ModelRuntime;
	logins: Logins;
	trust: Trust;
	ptys: Ptys;
	away: Away;
	/** Tell pages and hosts that pi's shared state changed. */
	changed(what: Events["global.changed"]["what"]): void;
}

const EXPOSURES: readonly McpExposure[] = ["codemode", "direct", "deferred", "hidden"];

/** A field of a request that names how an MCP server's tools are exposed. */
function exposureOf(value: unknown): McpExposure {
	const exposure = EXPOSURES.find((each) => each === value);
	if (!exposure) throw new Error("The request has no exposure.");
	return exposure;
}

/** A field of a request that names a range of a repository's revisions. */
function rangeOf(value: unknown): RevisionRange {
	const { from, to } = (value ?? {}) as Partial<RevisionRange>;
	return { from: text(from, "range"), to: text(to, "range") };
}

/** Move a file to the trash where the system has a `trash` command, else remove it, as pi's session picker does. */
async function discard(file: string): Promise<void> {
	await promisify(execFile)("trash", [file]).catch(() => rm(file, { force: true }));
}

/** The size of a terminal no page has sized yet. */
const UNSIZED = { cols: 80, rows: 24 };

/** The handler of everything a host asks: its session's terminals, each by its number among them. */
export function hostHandlers(ptys: Ptys): HostHandlers {
	const find = (session: string, number: number) => {
		const terminal = ptys.list(session).find((each) => each.number === number);
		if (!terminal) throw new Error(`This session has no terminal ${number}.`);
		return terminal;
	};
	return {
		"terminal.list": (_params, session) => ptys.list(session),
		"terminal.open": ({ cwd }, session) => ptys.open(folder(cwd), UNSIZED.cols, UNSIZED.rows, session),
		"terminal.read": ({ number }, session) => ptys.read(find(session, number).id),
		"terminal.write": ({ number, data }, session) => {
			const { id, exited } = find(session, number);
			if (exited !== undefined) throw new Error(`Terminal ${number}'s shell has ended.`);
			ptys.write(id, text(data, "input"));
			return null;
		},
	};
}

/** The handler of every method the server answers itself. */
export function handlers({
	agentDir,
	launchFolder,
	index,
	hosts,
	runtime,
	logins,
	trust,
	ptys,
	away,
	changed,
}: Parts): Handlers {
	const trusted = (cwd: string | undefined) => cwd !== undefined && trust.decided(cwd) === true;
	// Sign-ins and `models.json` change outside this process too: a pi in a terminal, a session's host. Reading them
	// again takes a few milliseconds, so every answer is of what is on disk now, as when pi opens its model list.
	// One at a time: pi drops what a refresh found when another overtakes it, and its caller would read the old
	// sign-ins. Who asks while one runs shares the next, for that one may have read the files already.
	let last: Promise<unknown> = Promise.resolve();
	let next: Promise<ModelRuntime> | undefined;
	const current = () => {
		if (next) return next;
		const refreshed = last.then(async () => {
			next = undefined;
			await runtime.refresh({ allowNetwork: false });
			return runtime;
		});
		last = refreshed.catch(() => {});
		next = refreshed;
		return refreshed;
	};
	return {
		"global.info": () => ({
			version: manifest.version,
			piVersion: VERSION,
			agentDir,
			home: homedir(),
			launchFolder,
		}),

		"sessions.list": () => index.list(),
		"sessions.search": ({ query, cwd }) => index.search(text(query, "query"), optionalText(cwd, "folder")),
		"sessions.create": ({ cwd, model, thinkingLevel }, page) =>
			hosts.create(page, {
				kind: "new",
				cwd: folder(cwd),
				model: model && { provider: text(model.provider, "provider"), id: text(model.id, "model") },
				// pi takes the nearest level the model has.
				thinkingLevel: optionalText(thinkingLevel, "thinking level") as ThinkingLevel | undefined,
			}),
		"sessions.open": ({ session }, page) => hosts.open(page, text(session, "session")),
		"sessions.close": ({ session }, page) => {
			hosts.close(page, text(session, "session"));
			return null;
		},
		"sessions.rename": async ({ session, name }) => {
			const host = hosts.find(text(session, "session"));
			if (host) {
				await host.ready;
				await host.ask("session.setName", { session, name: text(name, "name") });
				return null;
			}
			const row = index.get(session);
			if (!row) throw new Error("That session isn't here any more.");
			SessionManager.open(row.file).appendSessionInfo(text(name, "name"));
			await index.refresh(row.file);
			return null;
		},
		"sessions.settle": async ({ session, settled }) => {
			const row = index.get(text(session, "session"));
			if (!row) throw new Error("That session isn't here any more.");
			// One that works or waits for the person is not done.
			if (settled === true && (row.status === "working" || row.status === "waiting"))
				throw new Error("It is still at work.");
			// A session's file has one writer: its host while it is open.
			const host = hosts.find(session);
			if (host) {
				await host.ready;
				await host.ask("session.setSettled", { session, settled: settled === true });
			} else appendSettled(SessionManager.open(row.file), settled === true);
			await index.refresh(row.file);
			return null;
		},
		"sessions.delete": async ({ session }) => {
			await hosts.stop(text(session, "session"));
			ptys.closeOf(session);
			// Every file with its id, or an older copy would come up in its place. The session itself goes last, so a
			// failure on the way never leaves only the copy.
			const files = index.files(session);
			for (const file of files.toReversed()) await discard(file);
			await Promise.all(files.map((file) => index.refresh(file)));
			return null;
		},
		"sessions.import": ({ path, cwd }) =>
			hosts.import(text(path, "file"), cwd === undefined ? undefined : folder(cwd)),
		"sessions.stop": async ({ session }) => {
			await hosts.stop(text(session, "session"));
			return null;
		},

		"global.settings": ({ cwd }) => readSettings(agentDir, optionalText(cwd, "folder"), trusted(cwd)),
		"global.setSetting": ({ key, value, scope, cwd }) => {
			const project = scope === "global" ? undefined : text(cwd, "folder");
			if (project !== undefined && !trusted(project)) {
				throw new Error("A project's settings can be changed only in a folder you trust.");
			}
			writeSetting(agentDir, project, text(key, "key"), value);
			// A project's first settings file makes its folder one that needs trust. It had it, and keeps it.
			if (project !== undefined && !trusted(project)) trust.save(project, true, false);
			changed("settings");
			return null;
		},
		"global.models": async () => listModels(await current()),
		"global.modelDefaults": async () => readModelDefaults(await current(), agentDir),
		"global.setDefaultModel": async ({ provider, id }) => {
			await saveDefaultModel(await current(), agentDir, text(provider, "provider"), text(id, "model"));
			changed("settings");
			return null;
		},
		"global.providers": async () => listProviders(await current()),
		"global.login": ({ provider, method }, page) => {
			if (method !== "oauth" && method !== "api_key") throw new Error("The request has no way to sign in.");
			return { flow: logins.start(page, text(provider, "provider"), method) };
		},
		"global.loginRespond": ({ flow, id, response }) => {
			const answered = response?.kind === "value" ? response : ({ kind: "cancelled" } as const);
			logins.respond(text(flow, "sign-in"), text(id, "question"), answered);
			return null;
		},
		"global.loginCancel": ({ flow }) => {
			logins.cancel(text(flow, "sign-in"));
			return null;
		},
		"global.logout": async ({ provider }) => {
			await runtime.logout(text(provider, "provider"));
			changed("auth");
			return null;
		},
		"global.keybindings": () => readKeybindings(agentDir),
		"global.trust": ({ cwd }) => ({
			trusted: trust.decided(text(cwd, "folder")),
			hasResources: trust.hasResources(cwd),
			saved: trust.saved(cwd),
		}),
		"global.setTrust": ({ cwd, trusted, parent }) => {
			trust.save(text(cwd, "folder"), trusted === true, parent === true);
			changed("settings");
			return null;
		},
		"global.mcpServers": ({ cwd }) => readMcpConfig(agentDir, optionalText(cwd, "folder") ?? homedir(), trusted(cwd)),
		"global.setMcpServer": ({ name, cwd, enabled, exposure, inProject }) => {
			const patch = {
				...(typeof enabled === "boolean" ? { enabled } : {}),
				...(exposure === undefined ? {} : { exposure: exposureOf(exposure) }),
			};
			const project = optionalText(cwd, "folder") ?? homedir();
			writeMcpServer(agentDir, project, trusted(cwd), text(name, "server"), patch, inProject === true);
			// A project's first `mcp.json` makes its folder one that needs trust. It had it, and keeps it.
			if (inProject === true && !trusted(cwd)) trust.save(project, true, false);
			changed("mcp");
			return null;
		},
		"global.resources": ({ cwd }) => listResources(agentDir, text(cwd, "folder"), trusted(cwd)),
		"global.changelog": () => readChangelog(agentDir),
		"global.changelogUnseen": () => {
			const { unseen, recorded } = readChangelog(agentDir);
			return { unseen, recorded };
		},

		"away.state": () => away.state(),
		"away.set": async (patch) => {
			await away.set(patch);
			return null;
		},
		"phone.allow": async ({ battery }) => {
			await away.allow(battery === true);
			return null;
		},
		"phone.end": async () => {
			await away.end();
			return null;
		},
		"phone.pair": () => away.pair(),
		"phone.forget": async ({ id }) => {
			await away.forget(text(id, "phone"));
			return null;
		},

		"fs.folders": ({ path }) => listFolders(text(path, "folder")),
		"fs.find": ({ cwd, query }) => findFiles(agentDir, text(cwd, "folder"), text(query, "query")),
		"fs.recentFolders": () => recentFolders(index.list()),
		"fs.open": async ({ path }) => {
			await makeKeybindings(agentDir, text(path, "file"));
			await openFile(path);
			return null;
		},

		"git.stack": ({ cwd }) => readStack(folder(cwd)),
		"git.files": ({ root, range, folder: under }) =>
			readFiles(folder(root), rangeOf(range), optionalText(under, "folder")),
		"git.patch": ({ root, range, path, previous, full }) =>
			readPatch(
				folder(root),
				rangeOf(range),
				{ path: text(path, "file"), previous: optionalText(previous, "file") },
				full === true,
			),

		"pty.open": ({ cwd, cols, rows, session }) =>
			ptys.open(folder(cwd), count(cols, "width"), count(rows, "height"), optionalText(session, "session")),
		"pty.list": ({ session }) => ptys.list(text(session, "session")),
		"pty.attach": ({ id }, page) => ptys.attach(page, text(id, "terminal")),
		"pty.taken": ({ chars }, page) => {
			ptys.taken(page, count(chars, "length"));
			return null;
		},
		"pty.write": ({ id, data }) => {
			ptys.write(text(id, "terminal"), text(data, "input"));
			return null;
		},
		"pty.resize": ({ id, cols, rows }) => {
			ptys.resize(text(id, "terminal"), count(cols, "width"), count(rows, "height"));
			return null;
		},
		"pty.close": ({ id }) => {
			ptys.close(text(id, "terminal"));
			return null;
		},
	};
}
