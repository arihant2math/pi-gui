// The Resources section of the settings modal: what pi loaded for the folder the modal stands over. Context files in
// load order, the files that replace or extend the system prompt, skills, prompt templates, themes and the fixed
// extensions, each row saying where it comes from and copying its path. Over an open session, also its system prompt
// and Reload (pi's /reload).

import { Inventory2Icon } from "@earendil-works/elanor-icons-react/inventory-2";
import { CopyButton } from "@earendil-works/elanor-react";
import { useState } from "react";
import { useNarrowViewport } from "../../kit/viewport.ts";
import { notify } from "../../notices/notices.ts";
import { shortPath, useInfo } from "../../stores/info.ts";
import { useServer } from "../../transport/server.ts";
import { useSettingsFolder } from "../folder.ts";
import { ActionRow, LoadFailed, RowHeading, RowList, RowNote, SearchField, ValueRow } from "../rows.tsx";
import { defineSettingsSection } from "../sections.ts";
import { messages } from "./messages.ts";
import { type ResourceGroup, type ResourceRow, resourceGroups, SEARCH_FROM } from "./model.ts";
import styles from "./resources.module.css";
import { SystemPromptRow } from "./system-prompt.tsx";
import { type ResourcesState, useResources } from "./use-resources.ts";

function Resources() {
	const { cwd, session } = useSettingsFolder();
	const { state, read } = useResources(cwd);
	return <ResourcesView cwd={cwd} onRead={read} session={session} state={state} />;
}

/** What a `ResourcesView` takes. */
export interface ResourcesViewProps {
	/** The folder the resources are of; `undefined` while it isn't known. */
	cwd: string | undefined;
	/** The open session of that folder, when the modal stands over one. */
	session: string | undefined;
	state: ResourcesState;
	/** Reads the resources again; settles once they show. */
	onRead: () => Promise<void>;
}

/** The section over a state: the folder, a session's own rows, then the groups. */
export function ResourcesView({ cwd, session, state, onRead }: ResourcesViewProps) {
	const server = useServer();
	const home = useInfo()?.home;
	const [query, setQuery] = useState("");
	if (cwd === undefined || state.kind === "loading") return <RowNote>{messages.loading}</RowNote>;
	if (state.kind === "failed") return <LoadFailed onRetry={() => void onRead()} text={messages.couldntLoad} />;
	const searchable = state.found.resources.length >= SEARCH_FROM;
	const groups = resourceGroups(state.found, home, searchable ? query : "");
	const reload = async (open: string) => {
		await server.call("session.reload", { session: open });
		await onRead();
		notify("info", messages.reloaded);
	};
	return (
		<>
			<RowNote>{messages.loadedIn(shortPath(cwd, home))}</RowNote>
			{session === undefined ? null : (
				<RowList>
					<SystemPromptRow session={session} />
					<ActionRow label={messages.reload} onChoose={() => reload(session)} />
				</RowList>
			)}
			{searchable ? (
				<div className={styles.search}>
					<SearchField onChange={setQuery} placeholder={messages.search} value={query} />
				</div>
			) : null}
			{groups.length === 0 ? <RowNote>{messages.nothingFound}</RowNote> : null}
			{groups.map((group) => (
				<Group group={group} key={group.id} />
			))}
		</>
	);
}

function Group({ group }: { group: ResourceGroup }) {
	return (
		<>
			<RowHeading>{messages.groups[group.id]}</RowHeading>
			{group.id === "extensions" ? <RowNote>{messages.extensionsFixed}</RowNote> : null}
			{group.id === "context" && group.rows.length === 0 ? <RowNote>{messages.noContextFiles}</RowNote> : null}
			{group.rows.length === 0 ? null : (
				<RowList>
					{group.rows.map((row) => (
						<Row key={row.key} row={row} />
					))}
				</RowList>
			)}
			{group.warnings.map((warning) => (
				<RowNote key={warning}>{warning}</RowNote>
			))}
		</>
	);
}

/**
 * A resource's row: its name, a muted line under it, where it comes from and the button copying its path at the end.
 * On a phone the end has no room for words, so where it comes from starts the muted line.
 */
function Row({ row }: { row: ResourceRow }) {
	const narrow = useNarrowViewport();
	const under = narrow ? messages.under(row.source, row.description) : row.description;
	const description =
		under === undefined ? undefined : (
			<span className={styles.description} title={row.description}>
				{under}
			</span>
		);
	if (row.path === undefined)
		return <ValueRow description={description} label={row.label} value={narrow ? undefined : row.source} />;
	return (
		<ValueRow
			control={
				<span className={styles.end}>
					{narrow ? null : <span className={styles.source}>{row.source}</span>}
					<CopyButton
						aria-label={messages.copyPath}
						copiedLabel={messages.copied}
						errorLabel={messages.couldntCopy}
						value={row.path}
					/>
				</span>
			}
			description={description}
			label={row.label}
		/>
	);
}

defineSettingsSection({ id: "resources", title: messages.title, icon: Inventory2Icon, component: Resources });
