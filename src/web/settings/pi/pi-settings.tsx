// The General section of the settings modal: pi's settings, grouped under quiet headings, each row saved at once to the
// person's file (Global) or, over a session in a trusted folder, to the project's. A search above them filters the
// rows. What a row is and shows is the model's (model.ts); this file gathers and draws.

import { TuneIcon } from "@earendil-works/elanor-icons-react/tune";
import { useState } from "react";
import { detailPreference } from "../../conversation/index.ts";
import { useNarrowViewport } from "../../kit/viewport.ts";
import { shortPath, useInfo } from "../../stores/info.ts";
import { useModels } from "../../stores/models.ts";
import { useSettingsFolder } from "../folder.ts";
import {
	BrokenFile,
	ChoiceRow,
	InputRow,
	LoadFailed,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	SearchField,
	SwitchRow,
	ValueRow,
} from "../rows.tsx";
import { defineSettingsSection } from "../sections.ts";
import { openChangelog } from "./changelog.tsx";
import { messages } from "./messages.ts";
import { type Layers, matches, parseTyped, type Row, rowGroups, type Scope } from "./model.ts";
import { ModelThinking } from "./model-thinking.tsx";
import { SETTINGS, type Value } from "./settings.ts";
import { levelRows, levelsFound } from "./thinking-levels.ts";
import { type SettingsState, useSettingsLayers, type WriteSetting } from "./use-settings.ts";

const SCOPES = [
	{ value: "global", label: messages.global },
	{ value: "project", label: messages.thisProject },
] as const;

function PiSettings() {
	const folder = useSettingsFolder();
	// A project's own settings are offered over a session in a folder pi trusts.
	const project = folder.session !== undefined && folder.trusted ? folder.cwd : undefined;
	const settings = useSettingsLayers(project);
	return <PiSettingsView project={project !== undefined} session={folder.session} settings={settings} />;
}

/** The section over what was gathered: the settings files as far as they were read, and whether a project's is one. */
export function PiSettingsView({
	settings,
	project,
	session,
}: {
	settings: SettingsState;
	project: boolean;
	/** The session the modal stands over. */
	session: string | undefined;
}) {
	const [picked, setScope] = useState<Scope>("global");
	const [query, setQuery] = useState("");
	const home = useInfo()?.home;
	const scope = project ? picked : "global";
	if (settings.kind === "loading") return <RowNote>{messages.loading}</RowNote>;
	if (settings.kind === "failed") return <LoadFailed onRetry={settings.retry} text={messages.couldntLoad} />;
	const write: WriteSetting = async (key, value, to) => {
		await settings.write(key, value, to);
		// The transcript shows thinking as this says until a detail level is picked on this device; turning it here is
		// the later word, so that pick is dropped.
		if (key === "hideThinkingBlock") detailPreference.write(undefined);
	};
	return (
		<>
			{settings.broken.map(({ scope, path, why }) => (
				<BrokenFile key={path} path={path} shown={shortPath(path, home)} text={messages.fileBroken(scope, why)} />
			))}
			<SearchField onChange={setQuery} placeholder={messages.search} value={query} />
			{!project || query !== "" ? null : (
				<RowList>
					<ChoiceRow label={messages.changeFor} onPick={setScope} options={[...SCOPES]} value={scope} />
				</RowList>
			)}
			<Groups layers={settings.layers} query={query} scope={scope} session={session} write={write} />
		</>
	);
}

/** The groups a search finds, each its heading and rows; the rows this app adds to pi's stand in their groups. */
function Groups({
	layers,
	scope,
	query,
	write,
	session,
}: {
	layers: Layers;
	scope: Scope;
	query: string;
	write: WriteSetting;
	session: string | undefined;
}) {
	const info = useInfo();
	const models = useModels();
	const groups = rowGroups(SETTINGS, layers, scope, query);
	const levels = models.kind === "ready" ? levelRows(models.models, layers, scope) : [];
	const { fold, named } = levelsFound(levels, query);
	const about = matches(ABOUT, query);
	const drawn = Object.values(messages.groups).flatMap((heading) => {
		const rows = groups.find((group) => group.heading === heading)?.rows ?? [];
		const more =
			heading === messages.groups.thinking && (fold || named.length > 0) ? (
				<ModelThinking
					fold={fold}
					key="levels"
					layers={layers}
					models={models}
					rows={fold ? levels : named}
					scope={scope}
					session={session}
					write={write}
				/>
			) : heading === messages.groups.updates && about ? (
				<>
					<ValueRow label={messages.whatsNew} onChoose={openChangelog} />
					{info === undefined ? null : (
						<>
							<ValueRow label={messages.piVersion} value={info.piVersion} />
							<ValueRow label={messages.appVersion} value={info.version} />
						</>
					)}
				</>
			) : null;
		if (rows.length === 0 && more === null) return [];
		return [
			<section data-settings-group={heading} key={heading}>
				<RowHeading>{heading}</RowHeading>
				<RowList>
					{rows.map((row) => (
						<SettingRow key={row.setting.key} row={row} scope={scope} write={write} />
					))}
					{more}
				</RowList>
			</section>,
		];
	});
	return drawn.length === 0 ? <RowNote>{messages.nothingFound}</RowNote> : drawn;
}

/** What a search reads of the rows under Updates that are no setting. */
const ABOUT = [messages.groups.updates, messages.whatsNew, messages.piVersion, messages.appVersion].join("\n");

/** One setting's row: the control its model says, saving to `scope`'s file. */
function SettingRow({ row, scope, write }: { row: Row; scope: Scope; write: WriteSetting }) {
	const { setting, control } = row;
	const origin =
		row.origin === "project" ? messages.fromProject : row.overridden ? messages.projectSetsOwn : undefined;
	const description = messages.described(setting.description, origin);
	const save = (value: Value | null) => write(setting.key, value, scope);
	const narrow = useNarrowViewport();
	switch (control.kind) {
		case "switch":
			return <SwitchRow checked={control.checked} description={description} label={setting.label} onChange={save} />;
		case "choice":
		case "pick": {
			// A phone has no room for every value beside the label.
			const Choice = control.kind === "choice" && !narrow ? ChoiceRow : PickRow;
			return (
				<Choice
					description={description}
					label={setting.label}
					onPick={(id) => save(control.options.find((option) => option.id === id)?.value ?? null)}
					options={control.options.map(({ id, label }) => ({ value: id, label }))}
					value={control.chosen}
				/>
			);
		}
		case "number":
		case "text":
			return (
				<InputRow
					description={description}
					label={setting.label}
					onChange={async (text) => {
						const typed = parseTyped(setting, text);
						if ("refused" in typed) throw new Error(typed.refused);
						await save(typed.value);
					}}
					numeric={control.kind === "number"}
					placeholder={control.placeholder}
					unit={control.kind === "number" ? control.unit : undefined}
					value={control.text}
				/>
			);
	}
}

defineSettingsSection({ id: "pi", title: messages.title, icon: TuneIcon, component: PiSettings });
