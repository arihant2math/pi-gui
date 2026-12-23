// The cards of extensions' messages: a feature gives the messages of one type their own drawing, in a file of its own
// that calls `defineMessageCard`. A type without a card is drawn as its words (`rows/custom-row.tsx`).

import type { ComponentType } from "react";
import type { RowOf } from "../model/rows.ts";

/** What draws one extension's message. */
export type MessageCard = ComponentType<{ readonly row: RowOf<"custom"> }>;

const cards = new Map<string, MessageCard>();

/** Gives the messages of type `customType` the card `card`. Call it once per type, at a module's top level. */
export function defineMessageCard(customType: string, card: MessageCard): void {
	cards.set(customType, card);
}

/** The card registered for `customType`. */
export function messageCard(customType: string): MessageCard | undefined {
	return cards.get(customType);
}
