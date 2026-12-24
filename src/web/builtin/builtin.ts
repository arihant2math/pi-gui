// pi's built-in commands in the page: a registry of what `/name args` typed in the composer runs, what the command
// menu lists, and what a key of pi's does, each declared once in a file of its own with `definePageBuiltin` (it needs
// no session: Open settings) or `defineSessionBuiltin` (it acts on the session showing). `builtins.tsx` mounts their
// handlers. A feature's command of a session is declared the same way (New terminal, Open kernel); one of a single
// conversation, of which a session shows several, is mounted with that conversation (`conversation/handlers.ts`).

import type { ComponentType } from "react";
import type { ConversationId } from "../../protocol/session.ts";
import type { Command, CommandHandler } from "../commands/commands.ts";
import { defineSlashCommand } from "../conversation/index.ts";
import { type PageWorld, type SessionWorld, worldOf } from "./world.ts";

/** One completion of a slash command's argument. */
export interface Completion {
	value: string;
	description?: string;
}

/** A built-in command over the world `W`. */
export interface Builtin<W> {
	/** What the command menu lists it as and its key runs; none: typed only. */
	command?: Command;
	/** Its slash command, under pi's name. */
	slash?: {
		name: string;
		description: string;
		argumentHint?: string;
		/** Completions of its argument; `conversation` is the one it is typed in. */
		complete?(prefix: string, world: SessionWorld, conversation: ConversationId): Completion[];
	};
	/** Whether the menu and the key offer it now; always, when left out. */
	offered?(world: W): boolean;
	/**
	 * Runs it; `args` is what was typed after the slash command's name, `undefined` from the menu or a key, and
	 * `conversation` the one it was typed in. Left out by a built-in whose `view` handles its commands itself.
	 */
	run?(world: W, args: string | undefined, conversation?: ConversationId): ReturnType<CommandHandler>;
	/** What it draws while its world shows: a sheet of its own, or nothing but hooks. */
	view?: ComponentType<{ world: W }>;
}

const page: Builtin<PageWorld>[] = [];
const session: Builtin<SessionWorld>[] = [];

/** Adds a command of the page itself. Call it once per command, at a module's top level. */
export function definePageBuiltin(builtin: Builtin<PageWorld>): void {
	page.push(builtin);
	defineSlash(builtin.slash, builtin.run);
}

/** Adds a command of the session showing. Call it once per command, at a module's top level. */
export function defineSessionBuiltin(builtin: Builtin<SessionWorld>): void {
	session.push(builtin);
	defineSlash(builtin.slash, builtin.run);
}

function defineSlash(slash: Builtin<SessionWorld>["slash"], run: Builtin<SessionWorld>["run"]): void {
	if (slash === undefined || run === undefined) return;
	const { complete } = slash;
	defineSlashCommand({
		name: slash.name,
		description: slash.description,
		argumentHint: slash.argumentHint,
		run: (args, place) => run(worldOf(place.session), args.trim(), place.conversation),
		complete:
			complete === undefined
				? undefined
				: (prefix, place) => complete(prefix, worldOf(place.session), place.conversation),
	});
}

/** What tells a built-in from the others: its slash command's name, else its command's id, else its view's name. */
export function builtinKey<W>(builtin: Builtin<W>): string {
	return builtin.slash?.name ?? builtin.command?.id ?? builtin.view?.name ?? "";
}

/** The page's own built-ins, in the order declared. */
export function pageBuiltins(): readonly Builtin<PageWorld>[] {
	return page;
}

/** The session's built-ins, in the order declared. */
export function sessionBuiltins(): readonly Builtin<SessionWorld>[] {
	return session;
}
