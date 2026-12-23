// The words of the command menu and of keys.

/** Every string of this area, by key. */
export const messages = {
	menu: "Command menu",
	placeholder: "Search commands and sessions",
	results: "Results",
	close: "Close",
	back: "Back",
	nothingFound: "Nothing found",
	searching: "Searching…",
	waitingForKey: (keys: string) => `${keys} was pressed, waiting for the next key`,
	openMenu: "Open command menu",
	switchSession: "Switch session…",
	switchSessionPlaceholder: "Search sessions",
	couldntSearch: "Couldn't search the sessions.",
	switchSessionChip: "Session",
	commands: "Commands",
	sessions: "Sessions",
	untitled: "New session",
	searchMessagesFor: (query: string) => `Search messages for “${query}”`,
};
