// The words of the page's frame: the title row, the connection, the views that stand in for a failed one.

import { failure } from "../notices/notices.ts";

/** Every string of this area, by key. */
export const messages = {
	pi: "Pi",
	/** The tab's title: the screen's name, then the session's folder (the app's name where there is none). */
	titled: (title: string, folder: string | undefined) => `${title} · ${folder ?? "Pi"}`,
	/** Before the tab's title while a session wants the person. */
	titleMark: "● ",
	attention: { waiting: "Waiting for you", finished: "Finished", failed: "Stopped with an error" },
	finishedAway: "A run ended while you were away.",
	notifyMe: "Notify me next time",
	startupProblems: (worst: string, others: number) => `${worst} (and ${others} more)`,
	rail: "Projects and sessions",
	openRail: "Open sidebar",
	resizeRail: "Resize sidebar",
	connecting: "Connecting…",
	offline: "Offline",
	tryAgain: "Try again now",
	restarted: "Pi was restarted.",
	reload: "Reload",
	viewFailed: "This view stopped with an error.",
	details: "Details",
	notFound: "There is nothing at this address.",
	textBigger: "Bigger text",
	textSmaller: "Smaller text",
	textReset: "Actual text size",
	newSession: "New session",
	openSettings: "Open settings",
	toggleRail: "Show or hide the sidebar",
	couldntOpen: (why: string | undefined) =>
		why === undefined ? "Couldn't open the session." : failure("Couldn't open the session.", why),
	retry: "Retry",
	loadingSession: "Loading the session…",
	sessionStopped: "The session stopped unexpectedly",
	sessionClosed: "This session was closed",
	sessionGone: "This session isn't here any more",
	startAgain: "Start again",
};
