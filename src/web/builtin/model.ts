// pi's `/model` and `/thinking`, and its keys that cycle the model. With an argument they set it for the conversation
// they are typed in; without one they open the model's and the level's pages of the command menu (`../models`).

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ConversationId } from "../../protocol/session.ts";
import { defineCommand } from "../commands/commands.ts";
import { ChangeLevel, ChangeModel } from "../models/commands.tsx";
import { notify } from "../notices/notices.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import { exactModel, type ModelName } from "./model-match.ts";
import { runDeclared } from "./other-commands.ts";
import type { SessionWorld } from "./world.ts";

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

/** Goes to the next or the previous model; the footer shows the one it lands on, a notice says when there is no other. */
async function cycle(world: SessionWorld, direction: "forward" | "backward"): Promise<void> {
	const before = world.state()?.session.model;
	await world.server.call("session.cycleModel", { session: world.session, direction });
	const session = world.state()?.session;
	if (session === undefined || session.model !== before) return;
	notify("info", session.scopedModels.length > 0 ? messages.oneModelInScope : messages.oneModel);
}

const live = (world: SessionWorld) => world.state()?.live === true;

defineSessionBuiltin({
	command: defineCommand({ id: "app.model.cycleForward", title: messages.nextModel, searchTerms: ["Cycle model"] }),
	offered: live,
	run: (world) => cycle(world, "forward"),
});

defineSessionBuiltin({
	command: defineCommand({
		id: "app.model.cycleBackward",
		title: messages.previousModel,
		searchTerms: ["Cycle model"],
	}),
	offered: live,
	run: (world) => cycle(world, "backward"),
});
