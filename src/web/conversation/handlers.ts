// What features mount with a conversation's view without drawing in it: the handlers of their commands, which need
// the conversation's state and its place. A registry, so a feature adds its component with one
// `defineConversationHandlers`.

import type { ComponentType } from "react";
import type { ConversationState } from "./model/state.ts";

/** What a handlers component is given; its conversation's place comes from `useConversationPlace`. */
export interface ConversationHandlersProps {
	/** Changes with every event. */
	state: ConversationState;
}

const registered: ComponentType<ConversationHandlersProps>[] = [];

/** Mounts `component` with every conversation's view. Call it once per component, at a module's top level. */
export function defineConversationHandlers(component: ComponentType<ConversationHandlersProps>): void {
	registered.push(component);
}

/** Every handlers component, in the order registered. */
export function conversationHandlers(): readonly ComponentType<ConversationHandlersProps>[] {
	return registered;
}
