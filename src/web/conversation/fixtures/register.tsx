// The conversation's fixtures on the fixture page: each named state drawn as a session draws it.

import { defineFixture } from "../../fixtures/fixtures.ts";
import { ConversationFixtureView } from "./fixture-view.tsx";
import { conversationFixtures } from "./index.ts";

for (const fixture of conversationFixtures) {
	defineFixture({ id: `conversation/${fixture.id}`, render: () => <ConversationFixtureView fixture={fixture} /> });
}
