// The start screen's words.

import { failure } from "../notices/notices.ts";

/** Every string of this area, by key. */
export const messages = {
	heading: "What do you want to do?",
	workIn: "Work in",
	changeFolder: "Change folder",
	changeFolderCommand: "Change folder…",
	couldntStart: (why: string) => failure("Couldn't start the session.", why),
	couldntRun: (why: string) => failure("Couldn't run the command.", why),
	notRun:
		"The command didn't run: you left the start screen before its session had started. It's still in the field there.",
	couldntFindFolder: "Couldn't find a folder to work in.",
	folderChip: "Folder",
	folderPlaceholder: "Search recent folders, or type a path",
	recent: "Recent",
	use: (path: string) => `Use ${path}`,
	hintChoose: "to choose",
	hintGoInto: "to go into the folder",
	couldntList: (why: string) => failure("Couldn't list the folders.", why),
	nothingFound: "Nothing found",
	loading: "Loading…",
};
