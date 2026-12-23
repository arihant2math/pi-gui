// Commands (after Pi Roam's command model, apps/roam/src/api/v1/web/commands.ts and command-hooks.ts, its registry a
// plain map): a command is declared once, as a constant, and handled where its target shows. The command menu lists
// the declared ones that have a handler where the focus is; a key runs the same handler. A command whose id is one of
// pi's action ids (`app.session.new`) takes that action's keys from pi's `keybindings.json`.

import { type ComponentType, use, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { appleDevice, keyLabel } from "./key-events.ts";
import { type KeySteps, parseKey } from "./key-names.ts";
import { type Scope, ScopeContext } from "./scope.ts";

/** A named action: what the command menu lists and a key runs. */
export interface Command {
	id: string;
	/** Sentence case; ends in "…" when it asks for more before it acts. */
	title: string;
	icon?: ComponentType;
	/** Its default keys, as `mod+shift+t` or two steps `mod+; w`. Most commands have none. */
	keys?: string[];
	/** Other words the command menu finds it by. */
	searchTerms?: string[];
}

/** What a handler may answer: nothing, or a promise whose rejection is shown as a notice. */
// biome-ignore lint/suspicious/noConfusingVoidType: a handler with nothing to answer is a function returning `void`.
export type CommandHandler = () => void | Promise<unknown>;

const declared = new Map<string, Command>();
const handlers = new Map<string, { scope: Scope | undefined; run: CommandHandler }[]>();
let piKeys: Record<string, string[]> = {};
let bindings: Map<string, KeySteps[]> | undefined;
const listeners = new Set<() => void>();

/** Declares a command. Call it once per command, at a module's top level. */
export function defineCommand(command: Command): Command {
	declared.set(command.id, command);
	bindings = undefined;
	return command;
}

/** Every declared command, in the order declared. */
export function declaredCommands(): Command[] {
	return [...declared.values()];
}

/** Handle a command while this component is mounted; `undefined` leaves it unhandled. */
export function useCommand(command: Command, handler: CommandHandler | undefined): void {
	const scope = use(ScopeContext);
	const latest = useRef(handler);
	// With the commit, not after the paint: a key pressed in between runs the handler that was drawn.
	useLayoutEffect(() => {
		latest.current = handler;
	});
	const handled = handler !== undefined;
	useEffect(() => {
		if (!handled) return;
		const entry = { scope, run: () => latest.current?.() };
		const list = handlers.get(command.id) ?? [];
		handlers.set(command.id, list);
		list.push(entry);
		return () => {
			list.splice(list.indexOf(entry), 1);
		};
	}, [command.id, scope, handled]);
}

/** The handler of `command` in the innermost of `chain`'s scopes that has one. */
export function handlerOf(command: Command, chain: (Scope | undefined)[]): CommandHandler | undefined {
	return handledIn(command, chain)?.run;
}

/** `command`'s handler for `chain`, and how far out in the chain it was found (0: the innermost scope). */
export function handledIn(
	command: Command,
	chain: (Scope | undefined)[],
): { run: CommandHandler; depth: number } | undefined {
	const list = handlers.get(command.id);
	if (list === undefined) return undefined;
	for (const [depth, scope] of chain.entries()) {
		const entry = list.findLast((each) => each.scope === scope);
		if (entry !== undefined) return { run: entry.run, depth };
	}
	return undefined;
}

/** Takes pi's `keybindings.json` (action id to keys): a command with that id has those keys, its defaults replaced. */
export function setPiKeys(keys: Record<string, string[]>): void {
	piKeys = keys;
	bindings = undefined;
	for (const changed of listeners) changed();
}

/** Every command's keys in effect, parsed; a key that doesn't parse is left out. */
export function keyBindings(): Map<string, KeySteps[]> {
	if (bindings !== undefined) return bindings;
	bindings = new Map();
	for (const command of declared.values()) {
		const keys = (piKeys[command.id] ?? command.keys ?? []).flatMap((text) => {
			const parsed = parseKey(text);
			return parsed.kind === "key" ? [parsed.steps] : [];
		});
		if (keys.length > 0) bindings.set(command.id, keys);
	}
	return bindings;
}

function subscribe(changed: () => void): () => void {
	listeners.add(changed);
	return () => listeners.delete(changed);
}

/** A command's key as people read it ("⇧⌘T"), or undefined when it has none. */
export function useCommandKeys(command: Command): string | undefined {
	return useSyncExternalStore(subscribe, () => commandKeys(command));
}

/** `keys` (a key as declarations write it: "tab", "mod+k") written for people on this device: "⇥", "⌘K", "Ctrl+K". */
export function keyCaps(keys: string): string {
	const parsed = parseKey(keys);
	return parsed.kind === "key" ? keyLabel(parsed.steps, appleDevice()) : keys;
}

/** A command's first key in effect, written for people. */
export function commandKeys(command: Command): string | undefined {
	const first = keyBindings().get(command.id)?.[0];
	return first === undefined ? undefined : keyLabel(first, appleDevice());
}
