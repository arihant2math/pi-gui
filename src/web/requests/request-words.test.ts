// A request's question and the lines under it.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { UiRequest } from "../../protocol/session.ts";
import { requestWords } from "./request-words.ts";

test("a title of several lines is the question and the lines under it", () => {
	const title = "Trust project folder?\n/work/api\n\nThis allows pi to load the folder's .pi settings.";
	assert.deepEqual(requestWords({ id: "1", timeoutAt: undefined, kind: "select", title, options: [] }), {
		question: "Trust project folder?",
		detail: "/work/api\n\nThis allows pi to load the folder's .pi settings.",
	});
});

test("a confirmation's message and a form's reason stand under the question; an empty one doesn't", () => {
	const confirm = (message: string): UiRequest => ({
		id: "1",
		timeoutAt: undefined,
		kind: "confirm",
		title: "Allow rm -rf build/?",
		message,
	});
	assert.equal(requestWords(confirm("It deletes 214 files.")).detail, "It deletes 214 files.");
	assert.equal(requestWords(confirm(" ")).detail, undefined);
	const form = (reason: string | undefined): UiRequest => ({
		id: "2",
		timeoutAt: undefined,
		kind: "form",
		title: "Which database?",
		reason,
		questions: [],
	});
	assert.equal(requestWords(form("The migration differs.")).detail, "The migration differs.");
	assert.equal(requestWords(form(undefined)).detail, undefined);
});
