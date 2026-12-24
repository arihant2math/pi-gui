// pi's `/model` and `/thinking`, and its keys that cycle the model. With an argument they set it for the conversation
// they are typed in; without one they open the model's and the level's pages of the command menu (`../models`). The
// keys cycle the main conversation's model from any pane of the session but the side chat, which handles them itself.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ConversationId } from "../../protocol/session.ts";
import { defineCommand, useCommand } from "../commands/commands.ts";
import {
	type ConversationHandlersProps,
	defineConversationHandlers,
	useConversationPlace,
} from "../conversation/index.ts";
import { ChangeLevel, ChangeModel } from "../models/commands.tsx";
import { notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import { exactModel, type ModelName } from "./model-match.ts";
import { runDeclared } from "./other-commands.ts";
import { type SessionWorld, worldOf } from "./world.ts";

/** The models `/model` chooses among, as pi does: the ones cycling goes through, else every one signed in. */
function offeredModels(world: SessionWorld): readonly (ModelName & { name: string })[] {
	const scoped = world.state()?.session.scopedModels ?? [];
	return scoped.length > 0 ? scoped : world.models().filter((model) => model.available);
}

defineSessionBuiltin({
	slash: {
		name: "model",
		description: messages.modelSlash,
		argumentHint: "[provider/model]",
		complete: (prefix, world) => {
			const typed = prefix.toLowerCase();
			return offeredModels(world)
				.map((model) => ({ value: `${model.provider}/${model.id}`, description: model.name }))
				.filter(({ value, description }) => `${value} ${description}`.toLowerCase().includes(typed));
		},
	},
	run: async (world, args, conversation) => {
		const model = args ? exactModel(args, offeredModels(world)) : undefined;
		if (model === undefined) {
			// Anything looser than a model's name opens the list, as in pi.
			if (!runDeclared(ChangeModel)) throw new Error(messages.notReady);
			return;
		}
		const { provider, id } = model;
		await world.server.call("session.setModel", {
			session: world.session,
			conversation,
			provider,
			id,
			persist: false,
		});
	},
});

defineSessionBuiltin({
	slash: {
		name: "thinking",
		description: messages.thinkingSlash,
		argumentHint: "[level]",
		complete: (prefix, world, conversation) =>
			(world.state(conversation)?.session.thinkingLevels ?? [])
				.filter((level) => level.startsWith(prefix.toLowerCase()))
				.map((level) => ({ value: level })),
	},
	run: async (world, args, conversation) => {
		if (!args) {
			// The level's page is there for a model that has levels.
			if (!runDeclared(ChangeLevel)) throw new Error(messages.noThinking);
			return;
		}
		const levels = world.state(conversation)?.session.thinkingLevels ?? [];
		const level = levels.find((each) => each === args.toLowerCase());
		if (level === undefined) throw new Error(messages.noSuchLevel(args, levels));
		await setLevel(world, level, conversation);
	},
});

/** Sets a conversation's thinking level, the main one's unless another is named, as the footer's picker does. */
export function setLevel(world: SessionWorld, level: ThinkingLevel, conversation?: ConversationId): Promise<null> {
	return world.server.call("session.setThinkingLevel", {
		session: world.session,
		conversation,
		level,
		persist: false,
	});
}

const NextModel = defineCommand({
	id: "app.model.cycleForward",
	title: messages.nextModel,
	searchTerms: ["Cycle model"],
});

const PreviousModel = defineCommand({
	id: "app.model.cycleBackward",
	title: messages.previousModel,
	searchTerms: ["Cycle model"],
});

/**
 * Goes to a conversation's next or previous model, the main one's unless another is named; the footer shows the one it
 * lands on, a notice says when there is no other.
 */
async function cycle(
	world: SessionWorld,
	direction: "forward" | "backward",
	conversation?: ConversationId,
): Promise<void> {
	const before = world.state(conversation)?.session.model;
	await world.server.call("session.cycleModel", { session: world.session, conversation, direction });
	const session = world.state(conversation)?.session;
	if (session === undefined || session.model !== before) return;
	notify("info", session.scopedModels.length > 0 ? messages.oneModelInScope : messages.oneModel);
}

const live = (world: SessionWorld) => world.state()?.live === true;

defineSessionBuiltin({
	command: NextModel,
	offered: live,
	run: (world) => cycle(world, "forward"),
});

defineSessionBuiltin({
	command: PreviousModel,
	offered: live,
	run: (world) => cycle(world, "backward"),
});

/** The commands where the focus is in another live conversation than the main one: for the model there. */
function CycleOwnModel({ state }: ConversationHandlersProps) {
	const { session, conversation } = useConversationPlace();
	const own = conversation !== "main" && state.live;
	useCommand(NextModel, own ? () => cycle(worldOf(session), "forward", conversation) : undefined);
	useCommand(PreviousModel, own ? () => cycle(worldOf(session), "backward", conversation) : undefined);
	return null;
}

defineConversationHandlers(CycleOwnModel);
