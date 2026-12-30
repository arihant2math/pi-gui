// A page's requests: checked where they come in, then answered by the server's own handler or by the session's host.
//
// This is the server's trust boundary. A message is an object with a numeric id, a known method, and params that are
// an object or null; a handler checks the fields it uses. An answer's error is words for the person, never a stack.

import { statSync } from "node:fs";
import type { ServerMethods, SessionMethods } from "../protocol/methods.ts";
import type { Request, Response } from "../protocol/wire.ts";
import type { Page } from "./page.ts";

/** One handler per method the server answers itself. `page` is the page that asked. */
export type Handlers = {
	[M in keyof ServerMethods]: (
		params: Exclude<ServerMethods[M]["params"], null>,
		page: Page,
	) => ServerMethods[M]["result"] | Promise<ServerMethods[M]["result"]>;
};

/** Passes a `session.*` request to its host and answers what the host answered. */
export type Relay = (request: Request<keyof SessionMethods>) => Promise<Response>;

/**
 * What went wrong, said first as one sentence; the reason follows. The page knows it by its "Couldn't" and its full
 * stop (`failure` and `reason` in web/notices/notices.ts).
 */
const failed: Record<keyof ServerMethods, `Couldn't ${string}.`> = {
	"global.info": "Couldn't read this installation.",
	"sessions.list": "Couldn't list the sessions.",
	"sessions.search": "Couldn't search the sessions.",
	"sessions.create": "Couldn't start a session.",
	"sessions.open": "Couldn't open the session.",
	"sessions.close": "Couldn't close the session.",
	"sessions.rename": "Couldn't rename the session.",
	"sessions.settle": "Couldn't settle the session.",
	"sessions.delete": "Couldn't delete the session.",
	"sessions.import": "Couldn't import the session.",
	"sessions.stop": "Couldn't close the session.",
	"global.settings": "Couldn't read the settings.",
	"global.setSetting": "Couldn't change the setting.",
	"global.models": "Couldn't list the models.",
	"global.modelDefaults": "Couldn't read the model settings.",
	"global.setDefaultModel": "Couldn't save the default model.",
	"global.providers": "Couldn't list the providers.",
	"global.login": "Couldn't start the sign-in.",
	"global.loginRespond": "Couldn't continue the sign-in.",
	"global.loginCancel": "Couldn't cancel the sign-in.",
	"global.logout": "Couldn't sign out.",
	"global.keybindings": "Couldn't read the keyboard shortcuts.",
	"global.trust": "Couldn't check whether the folder is trusted.",
	"global.setTrust": "Couldn't save the trust decision.",
	"global.mcpServers": "Couldn't list the MCP servers.",
	"global.setMcpServer": "Couldn't change the MCP server.",
	"global.resources": "Couldn't list the resources.",
	"global.changelog": "Couldn't read the changelog.",
	"global.changelogUnseen": "Couldn't read the changelog.",
	"away.state": "Couldn't read whether this Mac stays awake.",
	"away.set": "Couldn't change the setting.",
	"phone.allow": "Couldn't turn on phone access.",
	"phone.end": "Couldn't turn off phone access.",
	"phone.pair": "Couldn't make a code for the phone.",
	"phone.forget": "Couldn't remove the phone.",
	"fs.folders": "Couldn't list that folder.",
	"fs.find": "Couldn't search the files.",
	"fs.recentFolders": "Couldn't list the recent folders.",
	"fs.open": "Couldn't open the file.",
	"git.stack": "Couldn't read the repository.",
	"git.files": "Couldn't list the changed files.",
	"git.patch": "Couldn't read the file's changes.",
	"pty.open": "Couldn't start a terminal.",
	"pty.list": "Couldn't list the terminals.",
	"pty.attach": "Couldn't open the terminal.",
	"pty.taken": "Couldn't go on with the terminal.",
	"pty.write": "Couldn't type into the terminal.",
	"pty.resize": "Couldn't resize the terminal.",
	"pty.close": "Couldn't close the terminal.",
};

const systemReasons: Record<string, string> = {
	ENOENT: "That file or folder doesn't exist.",
	ENOTDIR: "That isn't a folder.",
	EACCES: "Permission denied.",
	EPERM: "Permission denied.",
};

function reasonOf(error: unknown): string {
	if (!(error instanceof Error)) return String(error);
	return systemReasons[(error as NodeJS.ErrnoException).code ?? ""] ?? error.message;
}

/** A text field of a request. */
export function text(value: unknown, name: string): string {
	if (typeof value !== "string") throw new Error(`The request has no ${name}.`);
	return value;
}

/** A field of a request that names a folder there is. */
export function folder(value: unknown): string {
	const path = text(value, "folder");
	if (!statSync(path).isDirectory()) throw new Error("That isn't a folder.");
	return path;
}

/** A text field of a request that may be left out. */
export function optionalText(value: unknown, name: string): string | undefined {
	return value === undefined || value === null ? undefined : text(value, name);
}

/** A whole number at or above one, as a terminal's rows and columns are. */
export function count(value: unknown, name: string): number {
	if (typeof value !== "number" || !Number.isInteger(value) || value < 1)
		throw new Error(`The request has no ${name}.`);
	return value;
}

/** Answer one message of a page. A message that is not a request has no id to answer to and gets nothing. */
export async function answer(raw: string, page: Page, handlers: Handlers, relay: Relay): Promise<Response | undefined> {
	let message: unknown;
	try {
		message = JSON.parse(raw);
	} catch {
		return undefined;
	}
	if (typeof message !== "object" || message === null) return undefined;
	const { id, method, params = null } = message as Record<string, unknown>;
	if (typeof id !== "number") return undefined;
	if (typeof method !== "string" || typeof params !== "object") {
		return { id, ok: false, error: "The page sent a request the server can't read." };
	}
	if (method.startsWith("session.")) return relay({ id, method, params } as Request<keyof SessionMethods>);
	if (!Object.hasOwn(handlers, method)) return { id, ok: false, error: `The server has no method "${method}".` };
	const name = method as keyof ServerMethods;
	try {
		const handle = handlers[name] as (params: object, page: Page) => unknown;
		return { id, ok: true, result: await handle(params ?? {}, page) } as Response;
	} catch (error) {
		return { id, ok: false, error: `${failed[name]} ${reasonOf(error)}` };
	}
}
