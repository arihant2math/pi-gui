// "Default thinking level per model" in the General section: a row folding one row per model open, each a pick of that
// model's levels. A search that names a model shows its row without the fold. A change for the model the open session
// runs on applies the level now in force to that session at once, as in pi's `/settings`.

import { useState } from "react";
import { type Models, reloadModels } from "../../stores/models.ts";
import { useOpenSessions } from "../../stores/open-sessions.ts";
import { useServer } from "../../transport/server.ts";
import { FoldRow, LoadFailed, PickRow, RowNote } from "../rows.tsx";
import { messages } from "./messages.ts";
import type { Layers, Scope } from "./model.ts";
import {
	foldedRows,
	type LevelRow,
	levelInForce,
	MODEL_LEVELS,
	savedCount,
	savedLevels,
	withLevel,
} from "./thinking-levels.ts";
import type { WriteSetting } from "./use-settings.ts";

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
		const levels = withLevel(savedLevels(layers[scope]), row.key, level);
		await write(MODEL_LEVELS, levels, scope);
		const state = session === undefined ? undefined : sessions.read(session)?.conversations.get("main")?.session;
		const model = state?.model;
		if (session === undefined || model === undefined || `${model.provider}/${model.id}` !== row.key) return;
		// The other file has its say too: a project's level holds over Global's, and Global's once the project's is gone.
		const now = levelInForce({ ...layers, [scope]: { ...layers[scope], [MODEL_LEVELS]: levels } }, row.key);
		const next = state?.thinkingLevels.find((each) => each === now);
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
				count={messages.modelsSet(savedCount(layers, scope))}
				label={messages.modelThinking}
				onToggle={() => setOpen(!open)}
				open={open}
			/>
			{!open ? null : models.kind === "loading" ? (
				<RowNote>{messages.loading}</RowNote>
			) : models.kind === "failed" ? (
				<LoadFailed onRetry={() => reloadModels(server)} text={messages.couldntLoadModels} />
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
