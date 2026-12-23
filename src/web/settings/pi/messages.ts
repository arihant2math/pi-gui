// The words of the General section of the settings modal (pi's own settings, as its `/settings` has them): its rows'
// labels and descriptions, the scopes, the changelog.

const NUMBER = new Intl.NumberFormat();

/** Every string of this area, by key. */
export const messages = {
	title: "General",
	search: "Search settings",
	nothingFound: "Nothing found",
	loading: "Loading…",
	couldntLoad: "Couldn't load the settings.",
	couldntSave: "Couldn't save the setting. Try again.",

	changeFor: "Change settings for",
	global: "Global",
	thisProject: "This project",
	/** A project's choice that leaves the setting as Global has it; `value` is what that is, first so it stays in sight. */
	asGlobal: (value: string) => `${value} (Global)`,
	fromProject: "From this project.",
	projectSetsOwn: "This project sets its own.",
	/** A row's description and where its value comes from, as one line. */
	described: (description: string | undefined, origin: string | undefined) =>
		[description, origin].filter((part) => part !== undefined).join(" ") || undefined,

	on: "On",
	off: "Off",
	number: (value: number) => NUMBER.format(value),
	notSet: "Not set",
	wholeNumber: (min: number) => `Enter a whole number of ${NUMBER.format(min)} or more.`,
	wholeNumberBetween: (min: number, max: number) =>
		`Enter a whole number from ${NUMBER.format(min)} to ${NUMBER.format(max)}.`,

	groups: {
		conversation: "Conversation",
		context: "Context",
		tree: "Session tree",
		thinking: "Thinking",
		transcript: "Transcript",
		notices: "Notices and warnings",
		images: "Images",
		requests: "Requests",
		retries: "Retries",
		shell: "Shell",
		projects: "Projects and sharing",
		updates: "Updates",
	},

	modelThinking: "Default thinking level per model",
	modelThinkingHint: "The level a session starts with on a model, in place of the default level.",
	defaultLevel: "Default",
	/** A model and who offers it, as a row's label. */
	modelOf: (name: string, provider: string) => `${name} (${provider})`,
	searchForModel: "To set another model's level, search for its name above.",
	couldntLoadModels: "Couldn't load the models.",
	noModels: "No models yet. Sign in to a provider first.",
	/** A model no provider offers now that still has a level saved. */
	modelGone: "Not available now",

	whatsNew: "What's new",
	piVersion: "Pi version",
	appVersion: "App version",
	couldntLoadChangelog: "Couldn't load the changelog.",
	noChangelog: "No changelog entries.",
	retry: "Retry",
	/** The one line that stands for the changelog after an update, where the person asked for it short. */
	updatedTo: (version: string) => `Updated to Pi ${version}.`,
};
