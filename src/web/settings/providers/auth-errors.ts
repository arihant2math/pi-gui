// The failures a sign-in mends, recognised by pi's own words for them: an expired or missing sign-in when a message
// is sent or answered. The conversation offers "Sign in" on them, which leads to the Providers section, and says them
// in the page's words: pi's own name a command to type. Pure.

import { messages } from "./messages.ts";

/** A failure a sign-in mends: the provider to sign in to, by its id, where pi named one. */
export interface SignInOffer {
	provider: string | undefined;
	/** A stored sign-in that stopped working, as against none at all. */
	expired: boolean;
}

/** What `error`, pi's words for a failed send or answer, asks the person to sign in to; nothing for another failure. */
export function signInOffer(error: string): SignInOffer | undefined {
	const expired = /Authentication failed for "([^"]+)"/.exec(error) ?? /Run [`']\/login ([^`'\s]+)[`']/.exec(error);
	if (expired) return { provider: expired[1], expired: true };
	// pi writes "the selected model" where a session has none.
	if (/No API key found for the selected model\./.test(error)) return { provider: undefined, expired: false };
	const missing = /No API key found for (\S+?)\.(\s|$)/.exec(error) ?? /No API key for ([^\s/]+)\//.exec(error);
	if (missing) return { provider: missing[1], expired: false };
	return /^No model selected\./.test(error) || /No models available\./.test(error)
		? { provider: undefined, expired: false }
		: undefined;
}

/** What `offer` says in the page's words, `name` being its provider as people know it; nothing where pi named none. */
export function offerText(offer: SignInOffer, name: string | undefined): string | undefined {
	if (name === undefined) return undefined;
	return offer.expired ? messages.expired(name) : messages.missing(name);
}
