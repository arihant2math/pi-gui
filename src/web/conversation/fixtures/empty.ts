// A live session nothing was said in yet: a model is chosen, nothing else.

import { entries, snapshot } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

/** A session with no messages. */
export const empty: ConversationFixture = {
	id: "empty",
	title: "A new session",
	snapshot: snapshot("empty", entries()),
};
