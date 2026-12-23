// The words of the canvases: their pane, what the agent's window tools say on a run's line, and what the page says
// when the agent opens a link or notifies.

/** Every string of this area, by key. */
export const messages = {
	canvas: "Canvas",
	// The pane without its canvas, and a canvas without its content.
	loading: "Loading the canvas…",
	removed: "This canvas was removed.",
	couldntLoadPicture: "Couldn't load the picture.",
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
	couldntSend: (why: string) => `The canvas couldn't reach the agent: ${why}`,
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
	sessionFacts: "the session's facts",
	named: "Named",
	theSession: "the session",
};
