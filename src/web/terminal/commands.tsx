// The terminals' commands that work anywhere in a session (after Pi Roam's plugins/terminals/commands.ts and
// side-commands.tsx). New terminal opens the Terminals pane and leaves a request there: the pane opens the terminal,
// as only it can size one to the place it will show in.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { useSyncExternalStore } from "react";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { usePanes } from "../panes/panes.ts";
import { messages } from "./messages.ts";

/**
 * New terminal: one where the session works, shown. Cmd+Shift+T (Ctrl+Shift+T off a Mac): a browser's own reopen of
 * a closed tab gives way where a session shows, and goes on everywhere else.
 */
export const NewTerminal = defineCommand({
	id: "terminal.new",
	title: messages.newTerminal,
	icon: AddIcon,
	keys: ["mod+shift+t"],
});

/** The sessions a new terminal was asked for in, until their pane opened it. */
const asked = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(changed: () => void): () => void {
	listeners.add(changed);
	return () => listeners.delete(changed);
}

/** Whether a new terminal was asked for in `session` and its pane hasn't taken the request yet. */
export function useNewAsked(session: string): boolean {
	return useSyncExternalStore(subscribe, () => asked.has(session));
}

/** The pane of `session` opens the terminal asked for: the request is taken. */
export function takeNewAsked(session: string): void {
	asked.delete(session);
	for (const changed of listeners) changed();
}

/** Handles New terminal while `session` shows, its Terminals pane open or not. */
export function SessionTerminalCommands({ session }: { session: string }) {
	const panes = usePanes();
	useCommand(NewTerminal, () => {
		asked.add(session);
		for (const changed of listeners) changed();
		panes.open("terminal");
	});
	return null;
}
