// The words of the Providers section and its sign-in sheet.

import { failure } from "../../notices/notices.ts";

/** `why` ending as a sentence does. */
function sentence(why: string): string {
	return /[.!?…]$/.test(why) ? why : `${why}.`;
}

/** Every string of this section, by key. */
export const messages = {
	title: "Providers",
	search: "Search providers",
	noneFound: "No providers found.",
	loading: "Loading…",
	couldntLoad: "Couldn't load the providers.",
	signedIn: "Signed in",
	notSignedIn: "Not signed in",

	/** How a provider is signed in, under its name. Nothing is said of one that isn't. */
	subscription: "Subscription",
	account: "Account",
	apiKey: "API key",
	keyFrom: (variable: string) => `Key from ${variable}`,
	keyInModelsFile: "Key in models.json",
	keyFromOutside: "Key from outside Pi",
	stale: "The stored sign-in no longer works",
	outsideOnly: "Takes its key from the environment",

	signIn: "Sign in…",
	signInAgain: "Sign in again…",
	signOut: "Sign out…",
	removeKey: "Remove key…",
	signOutOf: (name: string) => `Sign out of ${name}?`,
	signOutText: "The sign-in stored on this computer is removed.",
	signOutAct: "Sign out",
	removeKeyOf: (name: string) => `Remove the API key for ${name}?`,
	removeKeyText: "The key stored on this computer is removed.",
	removeKeyAct: "Remove",

	signInTo: (name: string) => `Sign in to ${name}`,
	withSubscription: "Sign in with a subscription",
	withAccount: "Sign in with an account",
	withKey: "Use an API key",
	starting: "Starting…",
	signingIn: "Signing in…",
	pageOpened: "Sign in on the page that opened in your browser.",
	openAgain: "Open the page again",
	pageToOpen: "Sign in on the provider's page.",
	openPage: "Open the page",
	copyLink: "Copy link",
	enterCode: "Enter this code on the sign-in page:",
	copyCode: "Copy code",
	openSignInPage: "Open the sign-in page",
	continue: "Continue",
	cancel: "Cancel",
	done: "Done",
	tryAgain: "Try again",
	signedInTo: (name: string) => `You're signed in to ${name}.`,
	keySaved: (name: string) => `The API key for ${name} is saved.`,
	storedIn: (file: string) => `It's stored in ${file}.`,
	madeDefault: (model: string) => `${model} is now the default model.`,
	failed: (why: string) => failure("Couldn't sign in.", sentence(why)),

	/** A failure in a conversation that a sign-in mends, in place of pi's words for a terminal. */
	expired: (provider: string) => `The sign-in to ${provider} has expired, or ${provider} can't be reached.`,
	missing: (provider: string) => `${provider} isn't signed in.`,
};
