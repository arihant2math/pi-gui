// The words of the General section of the settings modal (pi's own settings, as its `/settings` has them): its rows'
// labels and descriptions, the scopes, the changelog.

import { failure } from "../../notices/notices.ts";
import type { Scope } from "./model.ts";

const NUMBER = new Intl.NumberFormat();
const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** Every string of this area, by key. */
export const messages = {
	title: "General",
	search: "Search settings",
	nothingFound: "Nothing found",
	loading: "Loading…",
	couldntLoad: "Couldn't load the settings.",
	couldntSave: (why: string) => failure("Couldn't save the setting.", why),
	/** The reason follows in the words of whatever read the file. */
	fileBroken: (scope: Scope, why: string) =>
		scope === "global"
			? `Pi couldn't read your settings.json, so your settings are missing here and can't be changed. ${why}`
			: `Pi couldn't read this project's settings.json, so its settings are missing here and can't be changed. ${why}`,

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
	numberIn: (unit: string, min: number, max: number | undefined) =>
		max === undefined
			? `Enter a number of ${unit}, ${NUMBER.format(min)} or more.`
			: `Enter a number of ${unit} from ${NUMBER.format(min)} to ${NUMBER.format(max)}.`,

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
	/** How many models have a level of their own, at the folded row's end; nothing while none has. */
	modelsSet: (count: number) => (count === 0 ? undefined : count === 1 ? "1 model" : `${NUMBER.format(count)} models`),
	defaultLevel: "Default",
	/** A model and who offers it, as a row's label. */
	modelOf: (name: string, provider: string) => `${name} (${provider})`,
	searchForModel: "To set another model's level, search for its name above.",
	couldntLoadModels: "Couldn't load the models.",
	noModels: "No models yet. Sign in to a provider first.",
	/** A model no provider offers now that still has a level saved. */
	modelGone: "Not available now",

	whatsNew: "What's new",
	/** A version's heading in the changelog: "1.10.0 · Dec 11, 2026". */
	version: (version: string, at: number) => `${version} · ${DAY.format(at)}`,
	piVersion: "Pi version",
	appVersion: "App version",
	couldntLoadChangelog: "Couldn't load the changelog.",
	noChangelog: "No changelog entries.",
	retry: "Retry",
	/** The one line that stands for the changelog after an update, where the person asked for it short. */
	updatedTo: (version: string) => `Updated to Pi ${version}.`,
};
