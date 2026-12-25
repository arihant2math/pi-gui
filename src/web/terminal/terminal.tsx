// A terminal: one feed of a program's output drawn live (`terminal-session.ts`), and the keyboard that answers it.
// After Pi Roam's apps/roam/plugins/terminals/terminal-view.tsx. Its keys with Ctrl or Alt go to the program and
// the app's own stay the app's (`app-keys.ts`). A terminal that only shows has no field: nothing in it takes the
// focus, and what is typed goes nowhere.

import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { appleDevice, isModifierKey, pressedOf } from "../commands/key-events.ts";
import { CommandScope } from "../commands/scope.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { errorText } from "../notices/notices.ts";
import { appTakes } from "./app-keys.ts";
import { isBrowserKey } from "./keyboard-input.ts";
import { messages } from "./messages.ts";
import styles from "./terminal.module.css";
import { TerminalSession } from "./terminal-session.ts";

/** Where a terminal's bytes come from and its input goes. */
export interface TerminalFeed {
	/** Everything written so far, to draw before live output. */
	replay(): Promise<string>;
	/** Follow output from now on. */
	subscribe(onData: (data: string) => void): () => void;
	/** What the person typed. */
	write(data: string): void;
	resize(cols: number, rows: number): void;
}

/**
 * Paste into terminal: the clipboard's text to the program of the terminal the focus is in, as typed (bracketed when
 * it asked). No default key: Cmd+V on a Mac and Ctrl+Shift+V elsewhere already paste through the browser.
 */
export const PasteInTerminal = defineCommand({ id: "terminal.paste", title: messages.pasteCommand });

/**
 * One terminal over `feed`, filling its box; `readOnly` shows output and takes no input. A new feed is a new
 * terminal: keep the same one while it shows. It asks `replay` once and subscribes the moment that answers, and
 * tells the feed its size at the start and at each change, `readOnly` or not, and again when it takes the focus or a
 * key: the feed's program may have been given another page's since.
 */
export function Terminal({
	feed,
	readOnly = false,
	label,
}: {
	feed: TerminalFeed;
	readOnly?: boolean;
	label: string;
}): ReactNode {
	const area = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const field = useRef<HTMLTextAreaElement>(null);
	const session = useRef<TerminalSession>(undefined);
	const [failure, setFailure] = useState<string>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: a terminal that begins or stops taking keys starts anew, as its field came or went.
	useEffect(() => {
		const started = new TerminalSession({
			feed,
			area: area.current!,
			content: content.current!,
			typing: field.current === null ? undefined : { field: field.current, takes: appTakes },
			onFailed: (error) => setFailure(errorText(error)),
		});
		session.current = started;
		started.start();
		return () => {
			started.stop();
			session.current = undefined;
			setFailure(undefined);
		};
	}, [feed, readOnly]);
	useFocusOnTap(area, field, session);
	useFocusFromAround(area, field);
	useKeysFromAround(area, field, session);
	const paste = useCallback(async () => {
		const text = await navigator.clipboard.readText().catch(() => {
			throw new Error(messages.pasteKey(appleDevice() ? "⌘V" : "Ctrl+Shift+V"));
		});
		session.current?.paste(text);
	}, []);
	return (
		<CommandScope aria-label={label} className={styles.terminal} data-terminal="" role="group">
			<TerminalCommands paste={readOnly ? undefined : paste} />
			<div className={styles.screen} ref={area}>
				<div className={styles.content} data-terminal-screen="" ref={content} />
				{readOnly ? null : (
					<textarea
						aria-label={messages.input}
						autoCapitalize="off"
						autoComplete="off"
						autoCorrect="off"
						className={styles.field}
						data-terminal-input=""
						ref={field}
						spellCheck={false}
					/>
				)}
			</div>
			<ErrorLine text={failure} />
		</CommandScope>
	);
}

/** The terminal's own commands, in its scope: Paste into terminal while it takes input. */
function TerminalCommands({ paste }: { readonly paste: (() => Promise<void>) | undefined }) {
	useCommand(PasteInTerminal, paste);
	return null;
}

/**
 * A tap or click on the screen focuses the field, unless it selected text or put the field under a finger for its
 * Paste menu. On click, not pointerup: a tap's mousedown follows its pointerup and would take the focus away again.
 */
function useFocusOnTap(
	area: RefObject<HTMLElement | null>,
	field: RefObject<HTMLTextAreaElement | null>,
	session: RefObject<TerminalSession | undefined>,
): void {
	useEffect(() => {
		const element = area.current!;
		const focus = () => {
			const input = field.current;
			if (input === null || session.current?.menu === true || window.getSelection()?.isCollapsed === false) return;
			// Focused already, maybe with the keyboard hidden (Android's Back): focusing again brings it back.
			if (document.activeElement === input) input.blur();
			input.focus({ preventScroll: true });
		};
		element.addEventListener("click", focus);
		return () => element.removeEventListener("click", focus);
	}, [area, field, session]);
}

/**
 * The focusable element around the screen (its pane's body), asked at each event: a pane that goes to another group
 * moves into another body, without mounting anew.
 */
function aroundOf(element: HTMLElement): Element | undefined {
	return element.parentElement?.closest("[tabindex]") ?? undefined;
}

/**
 * Moves the focus from the element around the screen to the field; whether it did: not in a terminal not shown
 * (another of its pane's shows), inert or without a field.
 */
function enterFromAround(element: HTMLElement, field: HTMLTextAreaElement | null): boolean {
	if (document.activeElement !== aroundOf(element) || element.clientWidth === 0) return false;
	field?.focus({ preventScroll: true });
	return document.activeElement === field;
}

/**
 * The focus landing on the focusable element around the screen (its pane's body: a pane focused by its key or its
 * tab) goes on to the field, also where it was there before the terminal mounted, so keys and the browser's paste
 * reach the program at once. Not from a press on the screen, which focuses the field on its click unless it selected
 * text (`useFocusOnTap`). Heard on the window, as the element around changes (`aroundOf`).
 */
function useFocusFromAround(area: RefObject<HTMLElement | null>, field: RefObject<HTMLTextAreaElement | null>): void {
	useEffect(() => {
		const element = area.current!;
		// Set before the pane's own capture handler focuses its body on the same press.
		let pressed = false;
		const take = () => {
			if (!pressed) enterFromAround(element, field.current);
		};
		const press = (event: PointerEvent) => {
			pressed = event.target instanceof Node && element.contains(event.target);
		};
		const release = () => {
			pressed = false;
		};
		take();
		window.addEventListener("focus", take, { capture: true });
		window.addEventListener("pointerdown", press, { capture: true });
		window.addEventListener("pointerup", release, { capture: true });
		window.addEventListener("pointercancel", release, { capture: true });
		return () => {
			window.removeEventListener("focus", take, { capture: true });
			window.removeEventListener("pointerdown", press, { capture: true });
			window.removeEventListener("pointerup", release, { capture: true });
			window.removeEventListener("pointercancel", release, { capture: true });
		};
	}, [area, field]);
}

/**
 * Selecting output leaves the focus on the focusable element around the screen, as focusing the field would drop the
 * selection (`useFocusOnTap`). What the person types or pastes there next goes to the field, which ends the selection:
 * all but what acts on the selection (Copy) or isn't the program's (a modifier alone, the browser's keys, the app's).
 * Heard on the document, as the element around changes: before the page's dispatcher, which leaves a key taken here.
 */
function useKeysFromAround(
	area: RefObject<HTMLElement | null>,
	field: RefObject<HTMLTextAreaElement | null>,
	session: RefObject<TerminalSession | undefined>,
): void {
	useEffect(() => {
		const element = area.current!;
		const press = (event: KeyboardEvent) => {
			// Not a key pressed elsewhere whose own handler moved the focus here (Enter in a menu).
			if (event.target !== aroundOf(element)) return;
			if (isModifierKey(event.key) || isBrowserKey(event) || isCopy(event) || appTakes(event)) return;
			if (enterFromAround(element, field.current)) session.current?.press(event);
		};
		const paste = (event: ClipboardEvent) => {
			if (!enterFromAround(element, field.current)) return;
			event.preventDefault();
			session.current?.paste(event.clipboardData?.getData("text/plain") ?? "");
		};
		document.addEventListener("keydown", press);
		document.addEventListener("paste", paste);
		return () => {
			document.removeEventListener("keydown", press);
			document.removeEventListener("paste", paste);
		};
	}, [area, field, session]);
}

/** Whether `event` copies what is selected off a Mac, where copying has Control: with nothing selected it interrupts. */
function isCopy(event: KeyboardEvent): boolean {
	const { ctrl, alt, shift, name } = pressedOf(event);
	if (appleDevice() || !ctrl || alt || shift || window.getSelection()?.isCollapsed !== false) return false;
	return name === "c" || name === "insert";
}
