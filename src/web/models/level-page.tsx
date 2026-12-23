// The thinking level's pages of the command menu. "Change thinking level…" sets the level of the conversation it was
// opened from; Tab on a level, or "Set default thinking level…", also saves it as the level models start at (pi's
// Ctrl+S). The levels are those the conversation's model takes; the one in use and the default are marked.

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { useSyncExternalStore } from "react";
import { keyCaps } from "../commands/commands.ts";
import { MenuMessage, MenuResult } from "../commands/menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../commands/menu-store.ts";
import { rankLabel } from "../commands/rank.ts";
import { errorText, notify } from "../notices/notices.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useServer } from "../transport/server.ts";
import { useModelDefaults } from "./defaults.ts";
import { messages } from "./messages.ts";
import type { Target } from "./model-page.tsx";

/** The thinking level's page for `target`; with `save`, a pick is also saved as the default. */
export function levelPage(target: Target, save: boolean): MenuPage {
	return {
		title: save ? messages.defaultLevelChip : messages.levelChip,
		placeholder: messages.searchLevels,
		hints: save ? undefined : [{ key: keyCaps("tab"), does: messages.alsoDefault, row: true }],
		component: (props) => <LevelPage {...props} save={save} target={target} />,
	};
}

function LevelPage({ query, close, target, save }: MenuPageProps & { target: Target; save: boolean }) {
	const server = useServer();
	const defaults = useModelDefaults();
	const sessions = useOpenSessions();
	const state = useSyncExternalStore(
		sessions.subscribe,
		() => sessions.read(target.session)?.conversations.get(target.conversation)?.session,
	);
	const levels = state?.thinkingLevels ?? [];
	if (levels.length < 2) return <MenuMessage>{messages.noLevels}</MenuMessage>;
	// pi's own default where none is saved.
	const saved = defaults.kind === "ready" ? (defaults.defaults.thinkingLevel ?? "medium") : undefined;
	const pick = (level: ThinkingLevel, persist: boolean) => {
		close();
		server.call("session.setThinkingLevel", { ...target, level, persist }).then(
			() => (persist ? notify("info", messages.defaultLevelSet(level)) : undefined),
			(error) => notify("error", errorText(error)),
		);
	};
	const found = levels.filter(
		(level) => rankLabel(query, messages.level(level)) > 0 || rankLabel(query, messages.levelHint(level)) > 0,
	);
	if (found.length === 0) return <MenuMessage>{messages.nothingFound}</MenuMessage>;
	return found.map((level) => (
		<MenuResult
			hint={messages.levelHint(level)}
			key={level}
			onContinue={save ? undefined : () => pick(level, true)}
			onPick={() => pick(level, save)}
			title={messages.level(level)}
			value={level}
		>
			{[
				level === state?.thinkingLevel ? messages.current : undefined,
				level === saved ? messages.isDefault : undefined,
			]
				.filter((mark) => mark !== undefined)
				.join(" · ")}
		</MenuResult>
	));
}
