// The server's own methods, one line of delegation each: the table the dispatcher answers from.

import { execFile } from "node:child_process";
import { unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { type ModelRuntime, SessionManager, VERSION } from "@earendil-works/pi-coding-agent";
import manifest from "../../package.json" with { type: "json" };
import type { Events } from "../protocol/methods.ts";
import { count, folder, type Handlers, optionalText, text } from "./dispatch.ts";
import { lockedExtensions } from "./extensions.ts";
import { findFiles, listFolders, recentFolders } from "./files.ts";
import type { Hosts } from "./hosts.ts";
import type { Logins } from "./logins.ts";
import { listModels, listProviders } from "./models.ts";
import { readChangelog, readKeybindings, readMcpServers } from "./pi-config.ts";
import type { Ptys } from "./ptys.ts";
import { listResources } from "./resources.ts";
import type { SessionIndex } from "./session-index.ts";
import { readSettings, writeSetting } from "./settings.ts";
import type { Trust } from "./trust.ts";

/** What the handlers work on. */
export interface Parts {
	agentDir: string;
	index: SessionIndex;
	hosts: Hosts;
	runtime: ModelRuntime;
	logins: Logins;
	trust: Trust;
	ptys: Ptys;
	/** Tell pages and hosts that pi's shared state changed. */
	changed(what: Events["global.changed"]["what"]): void;
}

/** Move a file to the trash where the system has a `trash` command, else remove it, as pi's session picker does. */
async function discard(file: string): Promise<void> {
	await promisify(execFile)("trash", [file]).catch(() => unlink(file));
}

/** The handler of every method the server answers itself. */
export function handlers({ agentDir, index, hosts, runtime, logins, trust, ptys, changed }: Parts): Handlers {
	const trusted = (cwd: string | undefined) => cwd !== undefined && trust.decision(cwd) === true;
	// Sign-ins and `models.json` change outside this process too: a pi in a terminal, a session's host. Reading them
	// again takes a few milliseconds, so every answer is of what is on disk now, as when pi opens its model list.
	const current = async () => {
		await runtime.refresh({ allowNetwork: false });
		return runtime;
	};
	return {
		"global.info": () => ({
			version: manifest.version,
			piVersion: VERSION,
			agentDir,
			home: homedir(),
			extensions: lockedExtensions(agentDir),
		}),

		"sessions.list": () => index.list(),
		"sessions.search": ({ query, cwd }) => index.search(text(query, "query"), optionalText(cwd, "folder")),
		"sessions.create": ({ cwd }, page) => hosts.create(page, folder(cwd)),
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
		"sessions.settle": ({ session, settled }) => {
			index.settle(text(session, "session"), settled === true);
			return null;
		},
		"sessions.delete": async ({ session }) => {
			const row = index.get(text(session, "session"));
			await hosts.stop(session);
			if (!row) return null;
			await discard(row.file);
			index.unmark(session);
			await index.refresh(row.file);
			return null;
		},
		"sessions.import": async ({ path, cwd }) => ({
			session: await hosts.import(text(path, "file"), optionalText(cwd, "folder")),
		}),

		"global.settings": ({ cwd }) => readSettings(agentDir, optionalText(cwd, "folder"), trusted(cwd)),
		"global.setSetting": ({ key, value, scope, cwd }) => {
			const project = scope === "global" ? undefined : text(cwd, "folder");
			if (project !== undefined && !trusted(project)) {
				throw new Error("A project's settings can be changed only in a folder you trust.");
			}
			writeSetting(agentDir, project, text(key, "key"), value);
			// A project's first settings file makes its folder one that needs trust. It had it, and keeps it.
			if (project !== undefined && !trusted(project)) trust.set(project, true, true, false);
			changed("settings");
			return null;
		},
		"global.models": async () => listModels(await current()),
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
		"global.trust": ({ cwd }) => {
			const decision = trust.decision(text(cwd, "folder"));
			return { trusted: decision, needsDecision: decision === undefined };
		},
		"global.setTrust": ({ cwd, trusted, remember, parent }) => {
			trust.set(text(cwd, "folder"), trusted === true, remember === true, parent === true);
			changed("settings");
			return null;
		},
		"global.mcpServers": ({ cwd }) => readMcpServers(agentDir, optionalText(cwd, "folder"), trusted(cwd)),
		"global.resources": ({ cwd }) => listResources(agentDir, text(cwd, "folder"), trusted(cwd)),
		"global.changelog": async () => ({ markdown: await readChangelog() }),

		"fs.folders": ({ path }) => listFolders(text(path, "folder")),
		"fs.find": ({ cwd, query }) => findFiles(agentDir, text(cwd, "folder"), text(query, "query")),
		"fs.recentFolders": () => recentFolders(index.list()),

		"pty.open": ({ cwd, cols, rows }) => ({
			id: ptys.open(folder(cwd), count(cols, "width"), count(rows, "height")),
		}),
		"pty.attach": ({ id }, page) => ptys.attach(page, text(id, "terminal")),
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
