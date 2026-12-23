// The start screen's words.

/** Every string of this area, by key. */
export const messages = {
	heading: "What do you want to do?",
	workIn: "Work in",
	changeFolder: "Change folder",
	changeFolderCommand: "Change folder…",
	couldntStart: (why: string) => `Couldn't start the session. ${why}`,
	couldntFindFolder: "Couldn't find a folder to work in. Choose one.",
	folderChip: "Folder",
	folderPlaceholder: "Search recent folders, or type a path",
	recent: "Recent",
	use: (path: string) => `Use ${path}`,
	hintChoose: "to choose",
	hintGoInto: "to go into the folder",
	couldntList: (why: string) => `Couldn't list the folders. ${why}`,
	nothingFound: "Nothing found",
	loading: "Loading…",
};
