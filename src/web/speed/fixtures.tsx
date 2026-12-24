// The speed figure's fixtures: before the first answer, while one streams, after, and after one that came in one piece.

import type { Speed } from "../../protocol/session.ts";
import type { ConversationFixture } from "../conversation/fixtures/fixture.ts";
import { ConversationFixtureView } from "../conversation/fixtures/fixture-view.tsx";
import { conversationFixtures } from "../conversation/fixtures/index.ts";
import { defineFixture } from "../fixtures/fixtures.ts";

function define(name: string, from: string, speed: Speed): void {
	const base = conversationFixtures.find((fixture) => fixture.id === from) as ConversationFixture;
	const { snapshot } = base;
	const fixture = { ...base, snapshot: { ...snapshot, state: { ...snapshot.state, speed } } };
	defineFixture({ id: `speed/${name}`, render: () => <ConversationFixtureView fixture={fixture} /> });
}

const last = { tokensPerSecond: 84.3, outputTokens: 1204, seconds: 14.28, firstTokenMs: 820 };

define("before", "empty", { live: undefined, last: undefined });
define("during", "streaming-answer", { live: 71, last });
define("after", "short-exchange", { live: undefined, last });
define("after-one-piece", "short-exchange", {
	live: undefined,
	last: { tokensPerSecond: undefined, outputTokens: 14, seconds: undefined, firstTokenMs: 1180 },
});
