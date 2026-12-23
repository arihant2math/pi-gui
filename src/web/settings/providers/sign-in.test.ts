// A sign-in's state over the sequences of steps a server relays: an API key, a browser sign-in, a device code.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { LoginEvent } from "../../../protocol/methods.ts";
import type { UiRequest } from "../../../protocol/session.ts";
import { answered, type SignIn, STARTED, stepped } from "./sign-in.ts";

const after = (events: LoginEvent[], from: SignIn = STARTED) => events.reduce(stepped, from);
const input = (id: string, title: string, secret = false): UiRequest => ({
	id,
	timeoutAt: undefined,
	kind: "input",
	title,
	placeholder: undefined,
	secret,
});

test("an API key sign-in asks for the key, masked, and ends once it is answered", () => {
	const asked = after([{ type: "prompt", request: input("1", "Enter Anthropic API key", true) }]);
	assert.deepEqual(
		asked.prompts.map((prompt) => prompt.kind === "input" && prompt.secret),
		[true],
	);
	const sent = answered(asked, "1");
	assert.deepEqual([sent.prompts, sent.answered], [[], true]);
	assert.equal(after([{ type: "done", error: undefined }], sent).phase, "done");
});

test("a pasted-code field goes by itself when the browser came back first", () => {
	const waiting = after([
		{ type: "auth_url", url: "https://example.invalid/authorize", instructions: "Open this URL" },
		{ type: "progress", message: "Waiting for the browser…" },
		{ type: "prompt", request: input("1", "Paste the authorization code") },
	]);
	assert.equal(waiting.page?.url, "https://example.invalid/authorize");
	assert.equal(waiting.prompts.length, 1);
	const back = stepped(waiting, { type: "prompt_dismiss", id: "1" });
	assert.deepEqual([back.prompts, back.answered], [[], false]);
	// The page to sign in on stays in sight while pi exchanges the code.
	assert.equal(back.page?.url, "https://example.invalid/authorize");
	assert.deepEqual(back.progress, ["Waiting for the browser…"]);
});

test("a device code, what the provider says and a choice stand together until the sign-in is over", () => {
	const choice: UiRequest = {
		id: "2",
		timeoutAt: undefined,
		kind: "select",
		title: "Which plan?",
		options: ["A", "B"],
	};
	const model = { provider: "p", id: "m", name: "M", reasoning: false, images: false, contextWindow: 1 };
	const going = after([
		{ type: "device_code", url: "https://example.invalid/device", code: "ABCD-1234" },
		{
			type: "info",
			message: "Use your work account.",
			links: [{ label: "Help", url: "https://example.invalid/help" }],
		},
		{ type: "prompt", request: choice },
	]);
	assert.deepEqual(going.device, { url: "https://example.invalid/device", code: "ABCD-1234" });
	assert.equal(going.notes[0]?.links[0]?.label, "Help");
	assert.equal(going.prompts[0]?.kind, "select");
	const done = stepped(going, { type: "done", error: undefined, model });
	assert.deepEqual([done.phase, done.prompts.length, done.model?.name], ["done", 0, "M"]);
});

test("a failure ends the sign-in with its reason, and nothing that comes after changes it", () => {
	const failed = after([
		{ type: "prompt", request: input("1", "Enter API key", true) },
		{ type: "done", error: "The key was refused." },
	]);
	assert.deepEqual([failed.phase, failed.error, failed.prompts.length], ["failed", "The key was refused.", 0]);
	assert.equal(stepped(failed, { type: "progress", message: "late" }), failed);
});
