// The failures a sign-in mends, recognised in pi's words and said in the page's.

import assert from "node:assert/strict";
import { test } from "node:test";
import { offerText, signInOffer } from "./auth-errors.ts";

test("pi's words for an expired or a missing sign-in name the provider to sign in to", () => {
	const expired =
		"Authentication failed for \"anthropic\". Credentials may have expired or network is unavailable. Run '/login anthropic' to re-authenticate.";
	assert.deepEqual(signInOffer(expired), { provider: "anthropic", expired: true });
	assert.deepEqual(signInOffer(`Couldn't send the message. ${expired}`), { provider: "anthropic", expired: true });
	assert.deepEqual(signInOffer("Meta session expired (status 401). Run `/login meta` to sign in again."), {
		provider: "meta",
		expired: true,
	});
	assert.deepEqual(signInOffer("No API key found for openai.\n\nUse /login to log into a provider"), {
		provider: "openai",
		expired: false,
	});
	assert.deepEqual(signInOffer("No API key found for the selected model.\n\nUse /login"), {
		provider: undefined,
		expired: false,
	});
	assert.deepEqual(signInOffer("No API key for google/gemini-4-neon"), { provider: "google", expired: false });
	assert.deepEqual(signInOffer("No model selected.\n\nUse /login to log into a provider"), {
		provider: undefined,
		expired: false,
	});
});

test("another failure offers no sign-in", () => {
	assert.equal(signInOffer("529 overloaded_error"), undefined);
	assert.equal(signInOffer("The model returned an empty response."), undefined);
});

test("an offer reads in the page's words where its provider is known", () => {
	assert.equal(
		offerText({ provider: "anthropic", expired: true }, "Anthropic"),
		"The sign-in to Anthropic has expired, or Anthropic can't be reached.",
	);
	assert.equal(offerText({ provider: "openai", expired: false }, "OpenAI"), "OpenAI isn't signed in.");
	assert.equal(offerText({ provider: undefined, expired: false }, undefined), undefined);
});
