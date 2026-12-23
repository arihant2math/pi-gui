// The commands of a conversation's model and thinking level, handled where a live conversation shows: pi's `/model`
// and `/thinking` as pages of the command menu, each also as the command that saves the pick as the default. "Change
// model…" has the id of pi's action, so pi's `keybindings.json` gives it its key.

import { defineCommand, useCommand } from "../commands/commands.ts";
import { openMenu } from "../commands/menu-store.ts";
import {
	type ConversationHandlersProps,
	defineConversationHandlers,
	useConversationPlace,
} from "../conversation/index.ts";
import { levelPage } from "./level-page.tsx";
import { messages } from "./messages.ts";
import { modelPage } from "./model-page.tsx";

/** Change model…: the models, to pick this conversation's. */
export const ChangeModel = defineCommand({
	id: "app.model.select",
	title: messages.changeModel,
	searchTerms: ["Switch model", "Select model"],
});

/** Set default model…: the models, to pick the one new sessions start on. */
export const SetDefaultModel = defineCommand({ id: "set-default-model", title: messages.setDefaultModel });

/** Change thinking level…: the levels the conversation's model takes. */
export const ChangeLevel = defineCommand({
	id: "change-thinking-level",
	title: messages.changeLevel,
	searchTerms: ["Reasoning", "Effort"],
});

/** Set default thinking level…: the levels, to pick the one models start at. */
export const SetDefaultLevel = defineCommand({ id: "set-default-thinking-level", title: messages.setDefaultLevel });

function ModelCommands({ state }: ConversationHandlersProps) {
	const { session, conversation } = useConversationPlace();
	const target = { session, conversation };
	// A conversation takes a model once its host is up; a model that doesn't think has no level to change.
	const thinks = state.live && state.session.thinkingLevels.length > 1;
	useCommand(ChangeModel, state.live ? () => openMenu(modelPage(target, false)) : undefined);
	useCommand(SetDefaultModel, state.live ? () => openMenu(modelPage(target, true)) : undefined);
	useCommand(ChangeLevel, thinks ? () => openMenu(levelPage(target, false)) : undefined);
	useCommand(SetDefaultLevel, thinks ? () => openMenu(levelPage(target, true)) : undefined);
	return null;
}

defineConversationHandlers(ModelCommands);
