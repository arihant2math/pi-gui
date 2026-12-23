// "Default thinking level per model" in the General section: a row folding one row per model open, each a pick of that
// model's levels. A search that names a model shows its row without the fold. A level saved for the model the open
// session runs on applies to that session at once, as in pi's `/settings`.

import { useCallback, useEffect, useState } from "react";
import type { ModelInfo } from "../../../protocol/methods.ts";
import { useOpenSessions } from "../../stores/open-sessions.ts";
import { useServer } from "../../transport/server.ts";
import { FoldRow, LoadFailed, PickRow, RowNote } from "../rows.tsx";
import { messages } from "./messages.ts";
import type { Layers, Scope } from "./model.ts";
import { foldedRows, type LevelRow, MODEL_LEVELS, savedCount, savedLevels, withLevel } from "./thinking-levels.ts";
import type { WriteSetting } from "./use-settings.ts";

/** The models providers offer, as far as they are read. */
export type Models =
	| { kind: "loading" }
	| { kind: "failed"; retry: () => void }
	| { kind: "ready"; models: ModelInfo[] };

/** The models, read when the section opens and again when a sign-in or the model list changes. */
export function useModels(): Models {
	const server = useServer();
	const [models, setModels] = useState<ModelInfo[] | "loading" | "failed">("loading");
	const read = useCallback(
		() =>
			server.call("global.models", null).then(setModels, () => {
				setModels("failed");
			}),
		[server],
	);
	useEffect(() => {
		void read();
		return server.on("global.changed", ({ what }) => {
			if (what === "auth" || what === "models") void read();
		});
	}, [server, read]);
	if (models === "loading") return { kind: "loading" };
	if (models !== "failed") return { kind: "ready", models };
	return {
		kind: "failed",
		retry: () => {
			setModels("loading");
			void read();
		},
	};
}

/** The fold and its models' rows while open; without `fold`, only `rows`: the models a search names. */
export function ModelThinking({
	models,
	rows,
	fold,
	layers,
	scope,
	write,
	session,
}: {
	models: Models;
	rows: readonly LevelRow[];
	fold: boolean;
	layers: Layers;
	scope: Scope;
	write: WriteSetting;
	/** The session the modal stands over, whose model a saved level applies to at once. */
	session: string | undefined;
}) {
	const server = useServer();
	const sessions = useOpenSessions();
	const [open, setOpen] = useState(false);

	const save = async (row: LevelRow, level: string | null) => {
		const own = savedLevels(scope === "global" ? layers.global : layers.project);
		await write(MODEL_LEVELS, withLevel(own, row.key, level), scope);
		const state = session === undefined ? undefined : sessions.read(session)?.conversations.get("main")?.session;
		const model = state?.model;
		if (session === undefined || model === undefined || `${model.provider}/${model.id}` !== row.key) return;
		// Taken away, the model is back at the level a session starts with.
		const fallback = [layers.project.defaultThinkingLevel, layers.global.defaultThinkingLevel, "medium"].find(
			(each): each is string => typeof each === "string",
		);
		const next = state?.thinkingLevels.find((each) => each === (level ?? fallback));
		// A session that can't take the level keeps its own; the setting is saved either way.
		if (next !== undefined)
			await server.call("session.setThinkingLevel", { session, level: next, persist: false }).catch(() => {});
	};

	const listed = fold ? foldedRows(rows) : { rows, cut: false };
	const picks = listed.rows.map((row) => <LevelPick key={row.key} onPick={(level) => save(row, level)} row={row} />);
	if (!fold) return picks;
	return (
		<>
			<FoldRow
				count={savedCount(layers, scope)}
				description={messages.modelThinkingHint}
				label={messages.modelThinking}
				onToggle={() => setOpen(!open)}
				open={open}
			/>
			{!open ? null : models.kind === "loading" ? (
				<RowNote>{messages.loading}</RowNote>
			) : models.kind === "failed" ? (
				<LoadFailed onRetry={models.retry} text={messages.couldntLoadModels} />
			) : rows.length === 0 ? (
				<RowNote>{messages.noModels}</RowNote>
			) : (
				<>
					{picks}
					{listed.cut ? <RowNote>{messages.searchForModel}</RowNote> : null}
				</>
			)}
		</>
	);
}

/** One model's row: its level picked from the levels it takes. */
function LevelPick({ row, onPick }: { row: LevelRow; onPick: (level: string | null) => Promise<void> }) {
	return (
		<PickRow
			description={row.gone ? messages.modelGone : undefined}
			label={row.label}
			onPick={(id) => onPick(id === "" ? null : id)}
			options={row.options.map(({ id, label }) => ({ value: id, label }))}
			value={row.chosen}
		/>
	);
}
