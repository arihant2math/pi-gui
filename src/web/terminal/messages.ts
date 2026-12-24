// The words of the terminals: the Terminals pane's, a terminal's own, and their commands'. After Pi Roam's
// plugins/terminals/messages.ts, kept where they apply.

import { failure } from "../notices/notices.ts";

/** Every string of this area, by key. */
export const messages = {
	title: "Terminals",
	/** The hidden field that takes a terminal's keys, named for screen readers. */
	input: "Terminal input",
	/** A terminal by its number in its session. */
	terminal: (number: number) => `Terminal ${number}`,
	newTerminal: "New terminal",
	pasteCommand: "Paste into terminal",
	/** Reading the clipboard was refused: how to paste anyway. */
	pasteKey: (key: string) => `The clipboard can't be read. Press ${key} in the terminal to paste.`,
	loading: "Loading…",
	couldntList: (why: string | undefined) =>
		why === undefined ? "Couldn't list the terminals." : failure("Couldn't list the terminals.", why),
	retry: "Retry",
	empty: "No terminals in this session",
	/** An ended terminal in the switcher's menu. */
	exitedShort: (code: number) => `exited ${code}`,
	close: (number: number) => `Close terminal ${number}`,
	remove: (number: number) => `Remove terminal ${number}`,
	/** The question before closing a terminal whose shell still runs. */
	closeTitle: (number: number) => `Close terminal ${number}?`,
	closeText: "Its shell is still running. Closing the terminal ends it, and any program in it.",
	closeAct: "Close",
	/** The line under an ended terminal. */
	exited: (code: number) => `Exited with code ${code}`,
	startAgain: "Start again here",
};
