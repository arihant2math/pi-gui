// The Models section of the settings modal: pi's `/scoped-models` and its model defaults. Which models model cycling
// goes through and in what order (`enabledModels`), the model a session starts on, and the level a model starts
// thinking at. Every change is saved at once, and the session the modal stands over follows it, as pi's own editor
// applies an edit to the session it is made in.

import "../../models/commands.tsx";
import { NetworkIntelligenceIcon } from "@earendil-works/elanor-icons-react/network-intelligence";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { useMemo } from "react";
import { hrefOf, usePlace } from "../../app/router.ts";
import { commandKeys, declaredCommands } from "../../commands/commands.ts";
import type { ListedModel } from "../../conversation/composer/footer/model-list.ts";
import { reloadModels, useModels } from "../../conversation/composer/footer/models.ts";
import { reloadModelDefaults, useModelDefaults } from "../../models/defaults.ts";
import { keyOf, patternsOf, type Scope, scopeOf, sessionScope } from "../../models/scope.ts";
import { shortPath, useInfo } from "../../stores/info.ts";
import { useOpenSessions } from "../../stores/open-sessions.ts";
import { useServer } from "../../transport/server.ts";
import { useSettingsFolder } from "../folder.ts";
import { LoadFailed, RowNote } from "../rows.tsx";
import { defineSettingsSection } from "../sections.ts";
import { useWrite } from "../use-write.ts";
import { listing } from "./listing.ts";
import { messages } from "./messages.ts";
import { ModelsView } from "./models-view.tsx";

/** pi's action that goes to the next model, whose key the section names. */
const NEXT_MODEL = "app.model.cycleForward";

function Models() {
	const server = useServer();
	const { route } = usePlace();
	const offered = useModels();
	const defaults = useModelDefaults();
	const { session } = useSettingsFolder();
	const home = useInfo()?.home;
	const sessions = useOpenSessions();
	const listed = useMemo(
		() => (offered.kind === "ready" ? listing(offered.models, offered.providerNames) : undefined),
		[offered],
	);
	/** The session under the modal, while it can take a change. */
	const live = () => {
		const state = session === undefined ? undefined : sessions.read(session)?.conversations.get("main");
		return session !== undefined && state?.live === true ? { session, state: state.session } : undefined;
	};

	const change = useWrite(async (run: () => Promise<unknown>) => {
		await run();
		await reloadModelDefaults(server);
	});
	const scopeWrite = useWrite(async (next: Scope) => {
		await server.call("global.setSetting", { key: "enabledModels", value: patternsOf(next), scope: "global" });
		const usable = new Map(
			listed?.usable.flatMap((group) => group.models.map((model) => [keyOf(model.info), model])),
		);
		const over = live();
		if (over !== undefined) {
			const models = sessionScope(next, [...usable.keys()]).flatMap(({ key, thinkingLevel }) => {
				const model = usable.get(key);
				return model === undefined ? [] : [{ provider: model.info.provider, id: model.info.id, thinkingLevel }];
			});
			await server.call("session.setScopedModels", { session: over.session, models });
		}
		await reloadModelDefaults(server);
	});

	if (offered.kind === "failed" || defaults.kind === "failed") {
		const retry = () => {
			reloadModels(server);
			void reloadModelDefaults(server);
		};
		return <LoadFailed onRetry={retry} text={messages.couldntLoad} />;
	}
	if (listed === undefined || defaults.kind === "loading") return <RowNote>{messages.loading}</RowNote>;

	const { model, thinkingLevels, error, modelsFile } = defaults.defaults;
	const setLevel = (listedModel: ListedModel, level: ThinkingLevel | null) =>
		change.write(async () => {
			const key = keyOf(listedModel.info);
			const { [key]: _, ...others } = thinkingLevels;
			const next = level === null ? others : { ...others, [key]: level };
			// The map's keys hold dots and slashes, so it is written whole; empty, it is taken away.
			const value = Object.keys(next).length === 0 ? null : next;
			await server.call("global.setSetting", { key: "modelThinkingLevels", value, scope: "global" });
			// A session on this model starts thinking at the level now, as in pi's settings.
			const over = live();
			const current = over?.state.model;
			if (over === undefined || level === null || current === undefined || keyOf(current) !== key) return;
			if (over.state.thinkingLevels.includes(level))
				await server.call("session.setThinkingLevel", { session: over.session, level, persist: false });
		});
	const next = declaredCommands().find((command) => command.id === NEXT_MODEL);
	return (
		<ModelsView
			broken={error === undefined ? undefined : { why: error, file: modelsFile, shown: shortPath(modelsFile, home) }}
			cycleKey={next === undefined ? undefined : commandKeys(next)}
			defaultModel={model === undefined ? undefined : keyOf(model)}
			levels={thinkingLevels}
			listing={listed}
			onDefault={({ info }) =>
				void change.write(() => server.call("global.setDefaultModel", { provider: info.provider, id: info.id }))
			}
			onLevel={(listedModel, level) => void setLevel(listedModel, level)}
			onScope={(scope) => void scopeWrite.write(scope)}
			overSession={live() !== undefined}
			providersHref={hrefOf(route, "providers")}
			refused={scopeWrite.refused ?? change.refused}
			scope={scopeWrite.asked === undefined ? scopeOf(defaults.defaults) : scopeWrite.asked.value}
		/>
	);
}

defineSettingsSection({ id: "models", title: messages.title, icon: NetworkIntelligenceIcon, component: Models });
