// Which of a session's startup problems are still to be said.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Diagnostic } from "../../protocol/session.ts";
import { takeUnsaid } from "./startup-notice.ts";

test("a startup problem is said once per host: again when the session's next host runs into it too", () => {
	const gone = (at: number): Diagnostic => ({ level: "error", message: "The folder is gone.", detail: undefined, at });
	assert.deepEqual(takeUnsaid("one", [gone(1)]), [gone(1)]);
	assert.deepEqual(takeUnsaid("one", [gone(1)]), [], "the session is shown again");
	assert.deepEqual(takeUnsaid("one", [gone(2)]), [gone(2)], "its host ended and another started");
});
