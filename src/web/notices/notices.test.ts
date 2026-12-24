// A failure's words: what failed is said once, whoever says it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { messages } from "./messages.ts";
import { failure } from "./notices.ts";

test("a failure says once what failed, then why", () => {
	const what = "Couldn't start the session.";
	// The server's own refusal has it already.
	const refused = "Couldn't start a session. That file or folder doesn't exist.";
	assert.equal(failure(what, refused), refused);
	// A lost connection and a session's host give the reason alone.
	assert.equal(
		failure(what, "The connection to Pi was lost."),
		"Couldn't start the session. The connection to Pi was lost.",
	);
});

test("a command that failed is named once, then why", () => {
	// The server's own sentence for it goes; all of the reason stays.
	assert.equal(
		messages.failed("Move back to active", "Couldn't settle the session. That session isn't here. It was deleted."),
		"Move back to active didn't work: That session isn't here. It was deleted.",
	);
	// A reason alone, and one with nothing after its "Couldn't …", stay whole.
	assert.equal(
		messages.failed("Settle", "The connection to Pi was lost."),
		"Settle didn't work: The connection to Pi was lost.",
	);
	assert.equal(messages.failed("Open", "Couldn't open a.html."), "Open didn't work: Couldn't open a.html.");
});
