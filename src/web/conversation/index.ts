// The conversation view: a conversation's state in the page, the transcript over the composer, and the Steps pane.
// What other areas use is exported here; the rest of this folder is its own.

export type { FooterItem } from "./composer/footer-items.ts";
export { defineFooterItem } from "./composer/footer-items.ts";
export type { SlashCommand } from "./composer/slash-commands.ts";
export { defineSlashCommand } from "./composer/slash-commands.ts";
export { StartComposer } from "./composer/start-composer.tsx";
export { ConversationView } from "./conversation-view.tsx";
export type { ConversationFixture } from "./fixtures/fixture.ts";
export { ConversationFixtureView } from "./fixtures/fixture-view.tsx";
export { conversationFixtures } from "./fixtures/index.ts";
export { applyEvent } from "./model/events.ts";
export type { ConversationState } from "./model/state.ts";
export { createConversation } from "./model/state.ts";
export { conversationSummary } from "./model/summary.ts";
export { conversationPanes } from "./steps/steps-pane.tsx";
export type { Label, ToolCard, ToolCardCall } from "./tools/card.ts";
export { defineToolCard } from "./tools/card.ts";
export { InColumn } from "./transcript/column.tsx";
export { DETAIL_LEVELS, detailPreference } from "./transcript/detail.ts";
export { ConversationFailed, ConversationLoading } from "./transcript/states.tsx";
