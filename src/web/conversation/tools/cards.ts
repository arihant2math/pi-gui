// Every tool's card: each file below gives its tools their cards as it loads (`defineToolCard`). A tool's card is
// one file and its line here.

import "../../canvas/tool-cards.ts";
import "../../subagents/agent-cards.tsx";
import "../../web-access/tool-cards.ts";
import "./bash-card.tsx";
import "./codemode-card.tsx";
import "./edit-card.tsx";
import "./ls-card.tsx";
import "./read-card.tsx";
import "./search-cards.tsx";
import "./write-card.tsx";
import { registeredCard, type ToolCard } from "./card.ts";
import { FallbackDetail } from "./fallback-detail.tsx";
import { fallbackWords } from "./fallback-words.ts";

const FALLBACK: ToolCard = { ...fallbackWords, detail: FallbackDetail };

/** The card of `tool`: the one registered for it, else the fallback's (any extension's or MCP server's tool). */
export function cardOf(tool: string): ToolCard {
	return registeredCard(tool) ?? FALLBACK;
}
