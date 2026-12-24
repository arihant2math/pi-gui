// The words of the Keyboard shortcuts section.

const list = new Intl.ListFormat(undefined, { style: "long", type: "conjunction" });

export const messages = {
	title: "Keyboard shortcuts",
	loading: "Loading…",
	couldntLoad: "Couldn't load the keyboard shortcuts.",
	/** The reason follows in the words of whatever read the file. */
	fileBroken: (why: string) => `Your own keys aren't in effect, as Pi couldn't read keybindings.json: ${why}`,
	search: "Search commands",
	pressKey: "Press a key…",
	searchByKey: "Search by pressing a key",
	noMatch: "No command matches.",
	areas: {
		sessions: "Sessions",
		messages: "Messages",
		writing: "Writing a message",
		models: "Model and thinking",
		transcript: "Transcript",
		tree: "Session tree",
		panes: "Panes",
		terminals: "Terminals",
		general: "General",
		extensions: "Extensions",
	},
	earlierMessage: "Earlier message",
	laterMessage: "Later message",
	onFirstLine: "On the first line",
	onLastLine: "On the last line",
	pickSuggestion: "Pick a suggestion",
	closeSuggestions: "Close the suggestions",
	pastePicture: "Paste a picture",
	extensionShortcut: "Extension shortcut",
	browserKeeps: (keys: string[]) => `A browser keeps ${list.format(keys)} for itself`,
	changeKeys: "Change keys",
	changedInFile: (path: string) => `Pi's own keys are changed in ${path}.`,
	copyPath: "Copy path",
	openFile: "Open keybindings.json",
};
