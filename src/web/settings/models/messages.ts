// The words of the Models section.

const NUMBER = new Intl.NumberFormat();

/** Every string of this section, by key. */
export const messages = {
	title: "Models",
	/** What the switches do. `key` is Next model's key where it has one. */
	note: (key: string | undefined) =>
		key === undefined
			? "The models switched on are the ones Next model goes through, and the model picker lists them first."
			: `The models switched on are the ones Next model (${key}) goes through, and the model picker lists them first.`,
	savedForAll: "A change is saved at once and holds for every session you start after it.",
	savedHereToo: "A change is saved at once, for this session and every one you start after it.",
	defaultModel: "Default model",
	notChosen: "Not chosen",
	modelOf: (name: string, provider: string) => `${name} · ${provider}`,
	cycle: "In the cycle",
	allModels: "All models",
	everyModel: "Every model is in the cycle.",
	noneOn: "No model is switched on, so Next model goes through every one.",
	notOffered: "Not offered by a provider you're signed in to",
	remove: (name: string) => `Remove ${name}`,
	earlier: (name: string) => `Move ${name} earlier`,
	later: (name: string) => `Move ${name} later`,
	search: "Search models",
	noneFound: "No models found.",
	allOn: "Switch all on",
	allOff: "Switch all off",
	theseOn: "Switch these on",
	theseOff: "Switch these off",
	providerOn: "All on",
	providerOff: "All off",
	onOf: (on: number, all: number) => `${NUMBER.format(on)} of ${NUMBER.format(all)} on`,
	models: (count: number) => (count === 1 ? "1 model" : `${NUMBER.format(count)} models`),
	showAll: (count: number) => `Show all ${NUMBER.format(count)}`,
	showMore: "Show more",
	notSignedIn: "Providers you aren't signed in to",
	signInFor: (provider: string) => `Sign in to ${provider} to use these.`,
	signIn: "Sign in…",
	inCycle: (name: string) => `${name} in the cycle`,
	more: (name: string) => `More for ${name}`,
	isDefault: "Default",
	setDefault: "Set as default",
	startsAt: "Starts thinking at",
	generalLevel: "The general level",
	loading: "Loading…",
	couldntLoad: "Couldn't load the models.",
	noProviders: "You aren't signed in to a provider yet.",
	/** pi's own words follow: what in the file it couldn't read. */
	fileBroken: (why: string) => `Pi couldn't read models.json, so the models it defines are missing. ${why}`,
	copyPath: "Copy path",
};
