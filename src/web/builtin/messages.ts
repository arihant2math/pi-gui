// The words of the built-in commands: their titles in the command menu, their lines in the composer's list after
// `/`, and what they say once they ran.

/** Every string of this area, by key. */
export const messages = {
	notShowing: "That session isn't showing.",
	notReady: "The session is still opening.",

	settingsSlash: "Open settings",
	signIn: "Sign in to a provider…",
	signInSlash: "Sign in to a provider",
	signedIn: (provider: string) => `${provider} · signed in`,
	signOut: "Sign out of a provider…",
	signOutSlash: "Sign out of a provider",
	scopedModels: "Choose models to cycle through…",
	scopedModelsSlash: "Choose the models to cycle through",
	shortcuts: "Show keyboard shortcuts",
	shortcutsSlash: "Show keyboard shortcuts",
	trustSlash: "Trust this folder",
	changelogSlash: "Show what's new in Pi",

	modelSlash: "Change the model",
	thinkingSlash: "Set the thinking level",
	nextModel: "Next model",
	previousModel: "Previous model",
	cycleThinking: "Next thinking level",
	oneModelInScope: "There's only one model to cycle through.",
	oneModel: "There's only one model.",
	noSuchLevel: (typed: string, levels: readonly string[]) =>
		`There's no thinking level “${typed}”. This model has ${levels.join(", ")}.`,
	noThinking: "This model doesn't think.",

	newSlash: "Start a new session in this folder",
	resumeSlash: "Switch to another session",

	rename: "Rename session…",
	nameSlash: "Name the session, or show its name",
	nameChip: "Name",
	namePlaceholder: "A name for this session",
	nameIt: (name: string) => `Name it “${name}”`,
	nameIs: (name: string) => `This session is named “${name}”.`,
	noName: "This session has no name.",

	info: "Show session info",
	infoSlash: "Show the session's file, messages, tokens and cost",

	copy: "Copy last answer",
	copySlash: "Copy the last answer",
	copied: "Copied the last answer.",
	nothingToCopy: "There's no answer to copy yet.",

	exportSession: "Export session…",
	exportSlash: "Export the session as HTML, or as JSONL to a path ending in .jsonl",
	exportChip: "Export",
	exportPlaceholder: "A path to write to, or pick a format",
	exportHtml: "As HTML",
	exportJsonl: "As JSONL",
	exportTo: (path: string) => `Export to ${path}`,
	exported: (path: string) => `Exported to ${path}`,
	copyPath: "Copy path",
	open: "Open",
	done: "Copied",

	importSession: "Import session…",
	importSlash: "Import a session from a JSONL file",
	importChip: "Import",
	importPlaceholder: "The path of a .jsonl file",
	importFile: (path: string) => `Import ${path}`,
	importHint: "to go into the folder",
	importNothing: "No .jsonl files here.",
	importing: "Importing…",
	importedBefore: "This session is already here, so nothing was imported.",
	importFolderGone: (folder: string) => `The session's folder isn't here: ${folder}`,
	importInto: (folder: string) => `Import into ${folder}`,

	share: "Share session",
	shareSlash: "Share the session by a link",
	shareRadius: "Your Radius organization can open it",
	shareGist: "Anyone with the link can open it",
	noSuchDestination: (typed: string) => `A session can't be shared to “${typed}”. Use radius or gist.`,
	sharing: "Sharing the session…",
	shared: {
		radius: (url: string) => `Shared with your Radius organization at ${url}`,
		gist: (url: string) => `Shared with anyone who has the link, at ${url}`,
	},
	copyLink: "Copy link",

	reload: "Reload settings, skills, prompts and context files",
	reloadSlash: "Reload settings, skills, prompts and context files",
	reloaded: "Reloaded settings, skills, prompts and context files.",

	closeSession: "Close session",
	quitSlash: "Close this session",

	debug: "Write debug log",
	debugSlash: "Write the session's messages to Pi's debug log",
	debugWritten: (path: string) => `Debug log written to ${path}`,

	expandTools: "Show or hide every step",
	toggleThinking: "Show or hide thinking",

	editDraft: "Edit message in a larger editor…",
	editorTitle: "Message",
	editorDone: "Done",
	cancel: "Cancel",

	clearDraft: "Clear message",
	exit: "Close session from an empty message",

	notificationsOn: "Turn on notifications",
	notificationsOff: "Turn off notifications",
	notificationsBlocked: "This browser blocks notifications for this page. Allow them in the browser's settings.",
	notificationsOffForApp: "Notifications are turned off for Pi GUI. Allow them in System Settings.",
};
