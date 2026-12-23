// A live session with no model chosen: nothing can be asked until one is.

import { snapshot } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

/** A session without a model. */
export const noModel: ConversationFixture = {
	id: "no-model",
	title: "No model chosen",
	snapshot: snapshot("no-model", [], { model: undefined, thinkingLevel: "off", thinkingLevels: ["off"] }),
};
