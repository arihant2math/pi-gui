// The page's one key listener (after Pi Roam's dispatcher, apps/roam/src/api/v1/web/key-dispatch.ts and
// pending-key.ts, much reduced): a key press runs the command it is bound to, where the focus is. Nothing else on the
// page listens for keys on `window` or `document`, but a terminal for the ones pressed on its pane's body (terminal.tsx),
// which it takes before this one sees them. A key that types runs no command while the focus is in a text
// field: a plain key, and on an Apple device Option with a key that types a character (Option+/ is "÷"). Nor do the
// field's own editing keys where Control is their modifier: Ctrl+X cuts there, though pi has it copy the answer. A
// two-step key waits for its second press, and says so in a hint at the window's foot; that second press is taken
// before any widget sees it (the person began a key, so an arrow that ends it is not the tab list's), and so is an
// Escape that gives the key up (it is not the composer's, which would stop the run).

import { createElement, type ReactNode, useEffect, useSyncExternalStore } from "react";
import { messages as noticeMessages } from "../notices/messages.ts";
import { errorText, notify } from "../notices/notices.ts";
import { type Command, type CommandHandler, declaredCommands, handledIn, handlerOf, keyBindings } from "./commands.ts";
import { appleDevice, isImeKey, isModifierKey, keyLabel, type Pressed, pressedOf, stepMatches } from "./key-events.ts";
import { isPlainStep, type KeyStep } from "./key-names.ts";
import { messages } from "./messages.ts";
import { scopeChain } from "./scope.ts";

/** A first step pressed, and the commands its second step may run. */
interface Pending {
	label: string;
	seconds: { command: Command; step: KeyStep }[];
}

let pending: Pending | undefined;
const listeners = new Set<() => void>();

function setPending(next: Pending | undefined): void {
	pending = next;
	for (const changed of listeners) changed();
}

/** Run a command's handler; a failure shows as a notice. */
export function runCommand(command: Command, handler: CommandHandler): void {
	const failed = (error: unknown) => notify("error", noticeMessages.failed(command.title, errorText(error)));
	try {
		handler()?.catch(failed);
	} catch (error) {
		failed(error);
	}
}

/** The second press of a two-step key, on the way down to its target: runs the command it completes; Escape ends the wait. */
function onSecondStep(event: KeyboardEvent): void {
	const waited = pending;
	if (waited === undefined || isImeKey(event) || isModifierKey(event.key)) return;
	setPending(undefined);
	const pressed = pressedOf(event);
	const chain = scopeChain(document.activeElement);
	for (const { command, step } of waited.seconds) {
		if (!stepMatches(step, pressed, appleDevice())) continue;
		const handler = handlerOf(command, chain);
		if (handler === undefined) continue;
		keepFromTarget(event);
		runCommand(command, handler);
		return;
	}
	if (event.key === "Escape") keepFromTarget(event);
}

/** The one place a key is kept from its target: it belongs to the key the person began. */
function keepFromTarget(event: KeyboardEvent): void {
	event.preventDefault();
	event.stopPropagation();
}

function onKeyDown(event: KeyboardEvent): void {
	if (event.defaultPrevented || isImeKey(event) || event.repeat || isModifierKey(event.key)) return;
	const apple = appleDevice();
	const pressed = pressedOf(event);
	const chain = scopeChain(document.activeElement);
	const typing = isTextField(document.activeElement);
	if (typing && isEditingKey(pressed, apple)) return;
	// macOS types characters with Option, also through a dead key: the terminal has the same rule.
	const optionTypes = apple && event.altKey && !event.ctrlKey && !event.metaKey && /^(.|Dead)$/u.test(event.key);
	const bindings = keyBindings();
	const seconds: Pending["seconds"] = [];
	let first: KeyStep | undefined;
	let nearest: { command: Command; run: CommandHandler; depth: number } | undefined;
	for (const command of declaredCommands()) {
		for (const steps of bindings.get(command.id) ?? []) {
			if (!stepMatches(steps[0], pressed, apple)) continue;
			if (typing && (optionTypes || isPlainStep(steps[0]))) continue;
			const handled = handledIn(command, chain);
			if (handled === undefined) continue;
			if (steps.length === 1) {
				// pi binds one key to several actions (Ctrl+P cycles the model and, in a list of sessions, shows their
				// paths): the handler nearest the focus has the key.
				if (nearest === undefined || handled.depth < nearest.depth) nearest = { command, ...handled };
				continue;
			}
			first = steps[0];
			seconds.push({ command, step: steps[1] });
		}
	}
	if (nearest !== undefined) {
		event.preventDefault();
		runCommand(nearest.command, nearest.run);
		return;
	}
	if (first === undefined) {
		if (unclaimed?.(pressed, typing)) event.preventDefault();
		return;
	}
	event.preventDefault();
	setPending({ label: keyLabel([first], apple), seconds });
}

/** Asked about a key no command claims; it answers whether it took the key. */
let unclaimed: ((pressed: Pressed, typing: boolean) => boolean) | undefined;

/** Have `take` asked about every key no command claims (a session's extension shortcuts: extension-keys.ts). */
export function onUnclaimedKey(take: typeof unclaimed): void {
	unclaimed = take;
}

/** Whether `pressed` is a text field's own key off a Mac: cut, copy, paste, select all, undo or redo. */
export function isEditingKey(pressed: Pressed, apple: boolean): boolean {
	if (apple || !pressed.ctrl || pressed.alt || pressed.shift || pressed.meta) return false;
	return ["x", "c", "v", "a", "z", "y"].includes(pressed.name ?? "");
}

/** Whether the keys that type go into `element`. */
export function isTextField(element: Element | null): boolean {
	return element instanceof HTMLElement && (element.isContentEditable || element.matches("input, textarea, select"));
}

/** Listens for keys for the page's life, and shows the hint of a pending two-step key. Mount it once. */
export function KeyDispatch(): ReactNode {
	useEffect(() => {
		window.addEventListener("keydown", onSecondStep, true);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onSecondStep, true);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, []);
	const waiting = useSyncExternalStore(
		(changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		() => pending,
	);
	return createElement(
		"div",
		{ "data-key-pending": waiting === undefined ? undefined : "", role: "status" },
		waiting === undefined ? null : messages.waitingForKey(waiting.label),
	);
}
