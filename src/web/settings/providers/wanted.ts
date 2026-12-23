// A sign-in asked for from elsewhere on the page (a conversation's failure, the composer's notice): the Providers
// section opens, and offers the provider that was asked for.

import { use } from "react";
import { hrefOf, RouterContext } from "../../app/router.ts";

let wanted: string | undefined;

/**
 * Answers what "Sign in" does elsewhere on the page: opens the Providers section, on `provider`'s sign-in if given.
 * A view drawn outside the page (a fixture of a conversation alone) has no settings to open.
 */
export function useSignInLink(): (provider?: string) => void {
	const router = use(RouterContext);
	return (provider) => {
		if (router === undefined) return;
		wanted = provider;
		router.go(hrefOf(router.place().route, "providers"));
	};
}

/** The provider a sign-in was asked for, once: the section takes it as it shows. */
export function takeWanted(): string | undefined {
	const taken = wanted;
	wanted = undefined;
	return taken;
}
