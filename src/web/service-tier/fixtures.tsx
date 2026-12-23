// The service tier picker's fixtures: a conversation's composer over each state of the tier.

import type { ModelRef, ServiceTier } from "../../protocol/session.ts";
import type { ConversationFixture } from "../conversation/fixtures/fixture.ts";
import { ConversationFixtureView } from "../conversation/fixtures/fixture-view.tsx";
import { conversationFixtures } from "../conversation/fixtures/index.ts";
import { defineFixture } from "../fixtures/fixtures.ts";

const base = conversationFixtures.find((fixture) => fixture.id === "short-exchange") as ConversationFixture;

const model = (provider: string, id: string, name: string): ModelRef => ({
	provider,
	id,
	name,
	reasoning: true,
	images: true,
	contextWindow: 1_000_000,
});

const standard = { id: "standard", label: "Standard", note: undefined };
const gemini = [standard, { id: "priority", label: "Priority", note: "1.8× the price" }];
const codex = [
	standard,
	{ id: "fast", label: "Fast", note: "Uses your plan's limits faster" },
	{ id: "ultrafast", label: "Ultrafast", note: "Uses your plan's limits faster" },
];

function define(name: string, model: ModelRef, serviceTier: ServiceTier): void {
	const { snapshot } = base;
	const fixture = { ...base, snapshot: { ...snapshot, state: { ...snapshot.state, model, serviceTier } } };
	defineFixture({ id: `service tier/${name}`, render: () => <ConversationFixtureView fixture={fixture} /> });
}

const neon = model("google", "gemini-4-neon", "Gemini 4 Neon");

define("no tiers", model("google", "gemini-3.5-flash", "Gemini 3.5 Flash"), {
	options: [],
	selected: "",
	served: undefined,
});
define("standard", neon, { options: gemini, selected: "standard", served: undefined });
define("priority", neon, { options: gemini, selected: "priority", served: "priority" });
define("served lower", neon, { options: gemini, selected: "priority", served: "standard" });
define("three tiers", model("openai-codex", "gpt-6.2-sol", "GPT-6.2 Sol"), {
	options: codex,
	selected: "ultrafast",
	served: undefined,
});
