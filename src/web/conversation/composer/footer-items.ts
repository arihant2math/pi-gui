// The items of the composer's footer row: a registry, so a feature adds one (the model picker, a figure, a selector)
// in a file of its own that calls `defineFooterItem`, imported once by `footer.tsx`.

import type { ComponentType } from "react";
import type { ConversationId } from "../../../protocol/session.ts";
import type { ConversationState } from "../model/state.ts";

/** What a footer item is given. */
export interface FooterItemProps {
	session: string;
	conversation: ConversationId;
	state: ConversationState;
	/** The composer is narrow: show the short form. */
	narrow: boolean;
}

/** One item of the composer's footer. */
export interface FooterItem {
	id: string;
	/** The pickers stand at the start, the figures at the end. */
	side: "start" | "end";
	/** Its place on its side: lower comes first. */
	order: number;
	component: ComponentType<FooterItemProps>;
}

const items = new Map<string, FooterItem>();

/** Adds an item to the composer's footer. Call it once per item, at a module's top level. */
export function defineFooterItem(item: FooterItem): FooterItem {
	items.set(item.id, item);
	return item;
}

/** The items of one side, in order. */
export function footerItems(side: FooterItem["side"]): FooterItem[] {
	return [...items.values()].filter((item) => item.side === side).sort((a, b) => a.order - b.order);
}
