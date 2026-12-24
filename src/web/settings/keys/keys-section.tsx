// The Keyboard shortcuts section of the settings modal (pi's `/hotkeys`, looking as Pi Roam's keys editor,
// apps/roam/plugins/commands/keys-editor.tsx, without its editing): every command with its keys in effect as key
// caps, by area, then the keys of the open session's extensions; searched by title or by pressing a key; and the
// file pi keeps its keys in, with what is wrong in it when pi couldn't read it. A key a browser never hands to a page
// says so under its command.

import { KeyboardIcon } from "@earendil-works/elanor-icons-react/keyboard";
import { CopyButton } from "@earendil-works/elanor-react";
import { Fragment, useMemo, useState } from "react";
import { declaredCommands } from "../../commands/commands.ts";
import { KeyCaps } from "../../commands/key-caps.tsx";
import { appleDevice, keyLabel } from "../../commands/key-events.ts";
import { keyText } from "../../commands/key-names.ts";
import { shortPath, useInfo } from "../../stores/info.ts";
import { useServer } from "../../transport/server.ts";
import { ActionRow, BrokenFile, LoadFailed, RowHeading, RowList, RowNote, ValueRow } from "../rows.tsx";
import { defineSettingsSection } from "../sections.ts";
import { type ExtensionShortcut, type KeyRow, type KeySearch, keyGroups, searchedGroups } from "./key-rows.ts";
import { KeySearchField, NO_SEARCH } from "./key-search.tsx";
import styles from "./keys.module.css";
import { messages } from "./messages.ts";
import { browserKeeps } from "./reserved.ts";
import { type PiKeysState, useExtensionShortcuts, usePiKeys } from "./use-keys.ts";

/** The file pi keeps its keys in: its full path, and the path as people write it. */
export interface KeysFile {
	path: string;
	short: string;
}

function Keys() {
	const { state, read } = usePiKeys();
	const shortcuts = useExtensionShortcuts();
	const info = useInfo();
	const server = useServer();
	const path = info === undefined ? undefined : `${info.agentDir}/keybindings.json`;
	return (
		<KeysView
			file={path === undefined ? undefined : { path, short: shortPath(path, info?.home) }}
			onOpen={(file) => server.call("fs.open", { path: file })}
			onRead={read}
			shortcuts={shortcuts}
			state={state}
		/>
	);
}

/** The section over what was gathered: pi's keys as far as they were read, the extension keys, the file. */
export function KeysView({
	state,
	shortcuts,
	file,
	onRead,
	onOpen,
}: {
	state: PiKeysState;
	shortcuts: readonly ExtensionShortcut[] | undefined;
	/** None until the installation's facts are in. */
	file: KeysFile | undefined;
	onRead: () => void;
	/** Opens the file at a path on the machine pi runs on. */
	onOpen: (path: string) => Promise<unknown>;
}) {
	const [apple] = useState(appleDevice);
	const [search, setSearch] = useState<KeySearch>(NO_SEARCH);
	const keys = state.kind === "ready" ? state.keys : undefined;
	const groups = useMemo(
		() => (keys === undefined ? [] : keyGroups(declaredCommands(), keys, shortcuts, apple)),
		[keys, shortcuts, apple],
	);
	if (state.kind === "loading") return <RowNote>{messages.loading}</RowNote>;
	if (state.kind === "failed") return <LoadFailed onRetry={onRead} text={messages.couldntLoad} />;
	const shown = searchedGroups(groups, search, apple);
	const searching = search.kind === "text" ? search.text.trim() !== "" : search.pressed !== undefined;
	return (
		<>
			{state.broken === undefined || file === undefined ? null : (
				<BrokenFile path={file.path} shown={file.short} text={messages.fileBroken(state.broken)} />
			)}
			<KeySearchField apple={apple} onSearch={setSearch} search={search} />
			{shown.length === 0 ? <RowNote>{messages.noMatch}</RowNote> : null}
			{shown.map((group) => (
				<Fragment key={group.area}>
					<RowHeading>{messages.areas[group.area]}</RowHeading>
					<RowList>
						{group.rows.map((row) => (
							<KeysRow apple={apple} key={row.id} row={row} />
						))}
					</RowList>
				</Fragment>
			))}
			{searching || file === undefined ? null : (
				<>
					<RowHeading>{messages.changeKeys}</RowHeading>
					<RowNote end={<CopyButton aria-label={messages.copyPath} value={file.path} />}>
						{messages.changedInFile(file.short)}
					</RowNote>
					<RowList>
						<ActionRow label={messages.openFile} onChoose={() => onOpen(file.path)} />
					</RowList>
				</>
			)}
		</>
	);
}

/** One row: what the keys do, each key's caps at the end, and under it the keys a browser keeps for itself. */
function KeysRow({ row, apple }: { row: KeyRow; apple: boolean }) {
	const kept = row.keys.filter((steps) => browserKeeps(steps, apple)).map((steps) => keyLabel(steps, apple));
	return (
		<ValueRow
			control={
				row.keys.length === 0 ? undefined : (
					<span className={styles.caps}>
						{row.keys.map((steps) => (
							<KeyCaps key={keyText(steps)} steps={steps} />
						))}
					</span>
				)
			}
			description={kept.length === 0 ? row.description : messages.browserKeeps(kept)}
			label={row.title}
			wholeLabel
		/>
	);
}

defineSettingsSection({ id: "keys", title: messages.title, icon: KeyboardIcon, component: Keys });
