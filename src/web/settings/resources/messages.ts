// The words of the Resources section of the settings modal.

/** Every string of this area, by key. */
export const messages = {
	title: "Resources",
	/** The folder the list is for; `folder` is its short path. */
	loadedIn: (folder: string) => `What Pi loads in ${folder}.`,
	loading: "Loading…",
	couldntLoad: "Couldn't load the resources.",
	search: "Search resources",
	nothingFound: "Nothing found",

	groups: {
		context: "Context files",
		system: "System prompt files",
		skills: "Skills",
		prompts: "Prompt templates",
		themes: "Themes",
		extensions: "Extensions",
	},
	noContextFiles: "No context files.",
	replacesSystemPrompt: "Replaces the system prompt",
	addsToSystemPrompt: "Adds to the system prompt",
	extensionsFixed:
		"This app loads these extensions and no others. Skills, prompt templates and context files load as they do in the terminal.",

	yours: "Yours",
	thisProject: "This project",
	pi: "Pi",
	thisApp: "This app",

	/** A phone's line under a name: where the resource comes from, then its description. */
	under: (source: string | undefined, description: string | undefined) =>
		[source, description].filter((part) => part !== undefined).join(" · ") || undefined,

	copyPath: "Copy path",
	copied: "Copied",
	couldntCopy: "Couldn't copy the path.",

	/** A file pi left out for another of the same name; both are short paths. */
	shadowed: (path: string, by: string) => `${path} isn't loaded: ${by} has the same name.`,
	/** What pi said about a file; `message` is pi's own. */
	warned: (path: string, message: string) => `${path}: ${message}`,

	systemPrompt: "System prompt",
	couldntLoadSystemPrompt: "Couldn't load the system prompt.",
	reload: "Reload",
	reloaded: "Reloaded settings, skills, prompts and context files.",
};
