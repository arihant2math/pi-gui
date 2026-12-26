// The words of the canvases: their pane, what the agent's window tools say on a run's line, and what the page says
// when the agent opens a link or notifies.

import type { Canvas } from "../../protocol/session.ts";

/** Where a part of a run's summary stands: "Showed a canvas" first, "…, showed a canvas" later. */
type Place = "first" | "later";

/** A summary's part: `verb` in its place's case, then one thing (`one`) or several (`many`, after their count). */
function part(verb: string, one: string, many: string): (count: number, place: Place) => string {
	return (count, place) =>
		`${place === "first" ? verb : verb.toLowerCase()} ${count === 1 ? one : `${count} ${many}`}`;
}

/** A summary's part that reads the same for any count. */
function always(words: string): (count: number, place: Place) => string {
	return (_count, place) => (place === "first" ? words : `${words[0]!.toLowerCase()}${words.slice(1)}`);
}

const KINDS: Record<Canvas["kind"], string> = {
	html: "Page",
	markdown: "Document",
	image: "Picture",
	code: "Code",
	diff: "Changes",
};

/** Every string of this area, by key. */
export const messages = {
	canvas: "Canvas",
	// The pane without its canvas, and a canvas without its content.
	loading: "Loading the canvas…",
	removed: "This canvas was removed.",
	couldntLoadPicture: (why?: string) =>
		why === undefined ? "Couldn't load the picture." : `Couldn't load the picture. ${why}`,
	/** A canvas whose file gave nothing, then why in pi's words ("No such file: …"). */
	couldntShow: (why: string) => `Couldn't show the canvas. ${why}`,
	retry: "Retry",
	loadingPicture: "Loading the picture…",
	/** A page that went to another address: the frame shows only what the agent wrote. */
	leftPage: "The page tried to load another address, so it was stopped.",
	showAgain: "Show again",
	/** The button a picture is: pressing it opens the viewer. */
	viewPicture: (title: string) => `View ${title}`,
	pictureDownload: "Download",
	pictureClose: "Close",
	/** What a canvas sent didn't reach the agent, then why. */
	couldntSend: (why: string) => `Couldn't send the canvas's message. ${why}`,
	/** The agent opened a link and the browser kept the tab from opening: the notice offers it. */
	wantsToOpen: (url: string) => `The agent wants to open ${url}`,
	open: "Open",
	/** A notification shown in the page: its title, then its body. */
	titled: (title: string, body: string) => `${title}: ${body}`,
	showSession: "Show session",
	// The tools' words on a run's line and in the Steps pane.
	showing: "Showing",
	showed: "Showed",
	updating: "Updating",
	updated: "Updated",
	removing: "Removing",
	removedCanvas: "Removed",
	aCanvas: "a canvas",
	listed: "Listed",
	canvases: "the canvases",
	read: "Read",
	waiting: "Waiting",
	waited: "Waited",
	forCanvas: "for a canvas",
	asking: "Asking",
	asked: "Asked",
	questions: (count: number) => (count === 1 ? "a question" : `${count} questions`),
	notified: "Notified",
	opening: "Opening",
	opened: "Opened",
	thePane: (pane: string) => `the ${pane} pane`,
	theWindow: "the window's panes",
	sessionFacts: "the session's facts",
	named: "Named",
	theSession: "the session",
	terminals: "the terminals",
	aTerminal: "a terminal",
	terminal: (number: number) => `terminal ${number}`,
	typing: "Typing",
	typed: "Typed",
	into: (terminal: string) => `into ${terminal}`,
	// Their calls' parts of a run's summary.
	showedCanvases: part("Showed", "a canvas", "canvases"),
	updatedCanvases: part("Updated", "a canvas", "canvases"),
	removedCanvases: part("Removed", "a canvas", "canvases"),
	readCanvases: part("Read", "a canvas", "canvases"),
	listedCanvases: always("Listed the canvases"),
	waitedForCanvas: always("Waited for a canvas"),
	askedQuestions: always("Asked you"),
	sentNotifications: part("Sent", "a notification", "notifications"),
	openedThings: part("Opened", "something", "things"),
	readWindow: always("Read the window's panes"),
	readSession: always("Read the session's facts"),
	namedSession: always("Named the session"),
	listedTerminals: always("Listed the terminals"),
	openedTerminals: part("Opened", "a terminal", "terminals"),
	readTerminals: part("Read", "a terminal", "terminals"),
	typedIntoTerminals: always("Typed into a terminal"),
	// Under an answer, the canvases its turn showed: each one's kind beside its title, and what a press does.
	kind: (kind: Canvas["kind"]) => KINDS[kind],
	shown: "Canvases shown",
	// Removing a canvas, at its pane's foot.
	remove: "Remove canvas…",
	removeTitle: (title: string) => `Remove “${title}”?`,
	removeText: "It leaves this session, and its pane closes.",
	removeAct: "Remove",
};
