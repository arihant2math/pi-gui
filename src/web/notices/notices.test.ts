// A failure's words: what failed is said once, whoever says it.

import assert from "node:assert/strict";
import { test } from "node:test";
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
