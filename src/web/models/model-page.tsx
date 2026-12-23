// The model's pages of the command menu. "Change model…" sets the model of the conversation it was opened from, for
// that session alone; Tab on a model, or "Set default model…", also saves it as the model new sessions start on (pi's
// Ctrl+S). The models in the cycle stand first, then the rest by provider; the one in use and the default are
// marked; typing ranks them as the composer's picker does.

import { useSyncExternalStore } from "react";
import type { ConversationId } from "../../protocol/session.ts";
import { hrefOf, usePlace } from "../app/router.ts";
import { keyCaps } from "../commands/commands.ts";
import { MenuGroup, MenuMessage, MenuResult } from "../commands/menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../commands/menu-store.ts";
import {
	groupedModels,
	type ListedModel,
	listedModels,
	modelKey,
	rankedModels,
} from "../conversation/composer/footer/model-list.ts";
import { useModels } from "../conversation/composer/footer/models.ts";
import { errorText, notify } from "../notices/notices.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useServer } from "../transport/server.ts";
import { useModelDefaults } from "./defaults.ts";
import { messages } from "./messages.ts";

/** The conversation a page of the menu changes. */
export interface Target {
	session: string;
	conversation: ConversationId;
}

/** How many models the page lists at once: the best matches of a search, or the first of the list. */
const SHOWN = 60;

/** The model's page for `target`; with `save`, a pick is also saved as the default. */
export function modelPage(target: Target, save: boolean): MenuPage {
	return {
		title: save ? messages.defaultModelChip : messages.modelChip,
		placeholder: messages.searchModels,
		hints: save ? undefined : [{ key: keyCaps("tab"), does: messages.alsoDefault, row: true }],
		component: (props) => <ModelPage {...props} save={save} target={target} />,
	};
}

function ModelPage({ query, close, target, save }: MenuPageProps & { target: Target; save: boolean }) {
	const server = useServer();
	const { route } = usePlace();
	const offered = useModels();
	const defaults = useModelDefaults();
	const sessions = useOpenSessions();
	const state = useSyncExternalStore(
		sessions.subscribe,
		() => sessions.read(target.session)?.conversations.get(target.conversation)?.session,
	);
	if (offered.kind === "loading") return <MenuMessage>{messages.loading}</MenuMessage>;
	if (offered.kind === "failed") return <MenuMessage>{messages.couldntLoad}</MenuMessage>;
	const groups = groupedModels(
		listedModels(offered.models, offered.providerNames),
		state?.scopedModels ?? [],
		state?.model?.provider,
	);
	if (groups.length === 0)
		return (
			<>
				<MenuMessage>{messages.noModels}</MenuMessage>
				<MenuResult href={hrefOf(route, "providers")} title={messages.signIn} value="sign-in" />
			</>
		);

	const inUse = state?.model === undefined ? undefined : modelKey(state.model);
	const saved = defaults.kind === "ready" ? defaults.defaults.model : undefined;
	const defaultKey = saved === undefined ? undefined : modelKey(saved);
	const pick = (model: ListedModel, persist: boolean) => {
		close();
		const { provider, id, name } = model.info;
		server.call("session.setModel", { ...target, provider, id, persist }).then(
			() => (persist ? notify("info", messages.defaultModelSet(name)) : undefined),
			(error) => notify("error", errorText(error)),
		);
	};
	const row = (model: ListedModel) => (
		<MenuResult
			hint={model.providerLabel}
			key={model.key}
			onContinue={save ? undefined : () => pick(model, true)}
			onPick={() => pick(model, save)}
			title={model.info.name}
			value={model.key}
		>
			{[
				model.key === inUse ? messages.current : undefined,
				model.key === defaultKey ? messages.isDefault : undefined,
			]
				.filter((mark) => mark !== undefined)
				.join(" · ")}
		</MenuResult>
	);

	const ranked = rankedModels(groups, query);
	if (ranked !== undefined) {
		if (ranked.length === 0) return <MenuMessage>{messages.nothingFound}</MenuMessage>;
		return ranked.slice(0, SHOWN).map(row);
	}
	// The list's first models, group by group; typing finds the others.
	let left = SHOWN;
	return groups.map((group) => {
		const models = group.models.slice(0, left);
		left -= models.length;
		if (models.length === 0) return null;
		return (
			<MenuGroup
				key={group.provider ?? ""}
				title={group.provider === undefined ? messages.inCycle : group.providerLabel}
			>
				{models.map(row)}
			</MenuGroup>
		);
	});
}
