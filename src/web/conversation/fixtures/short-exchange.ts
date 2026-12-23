// Two questions and two short answers, no tools.

import { assistant, clock, entries, snapshot, system, text, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

/** Two questions and two short answers. */
export const shortExchange: ConversationFixture = {
	id: "short-exchange",
	title: "Two questions and answers",
	snapshot: snapshot(
		"short-exchange",
		entries(
			system(t(0)),
			user(t(0), "What's the difference between `npm ci` and `npm install`?"),
			assistant(t(1), [
				text(
					"`npm ci` installs exactly what `package-lock.json` says and fails if the lock file and `package.json` disagree. It deletes `node_modules` first, so it's slower on a warm folder but the result is always the same.\n\n`npm install` resolves versions again and may rewrite the lock file. Use `npm ci` in CI and `npm install` when you change dependencies.",
				),
			]),
			user(t(42), "Does `npm ci` run postinstall scripts?"),
			assistant(t(1), [
				text("Yes, unless you pass `--ignore-scripts`. It runs the same lifecycle scripts as `npm install`."),
			]),
		),
	),
};
