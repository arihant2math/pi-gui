// The Appearance section of the settings modal: the theme, the text size and the sidebar's form, which are this
// device's alone, and pi's own theme. pi's `theme` setting names a terminal theme; here it colors what extensions show
// (statuses, widgets) and exported sessions, never the app. "App colors" is pi's `system` theme, whose colors the page
// draws as its own in light and dark; Dark and Light are pi's built-in themes; the rest are the themes pi loads from
// the person's folder, the project's and packages. Each row is saved at once.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { PaletteIcon } from "@earendil-works/elanor-icons-react/palette";
import { RemoveIcon } from "@earendil-works/elanor-icons-react/remove";
import { Button, IconButton } from "@earendil-works/elanor-react";
import { useEffect, useRef, useState } from "react";
import { TEXT_SIZES, textSize } from "../app/text-size.tsx";
import { THEMES, theme } from "../app/theme.ts";
import { useStored } from "../kit/stored.ts";
import { threadList } from "../rail/thread-list.ts";
import { useInfo } from "../stores/info.ts";
import { useServer } from "../transport/server.ts";
import styles from "./appearance.module.css";
import { useSettingsFolder } from "./folder.ts";
import { messages } from "./messages.ts";
import { rereadPiSettings, usePiSettings } from "./pi/pi-setting.ts";
import { saveSetting } from "./pi/use-settings.ts";
import { ChoiceRow, PickRow, RowList, SwitchRow, ValueRow } from "./rows.tsx";
import { defineSettingsSection } from "./sections.ts";

function Appearance() {
	const [chosen, setTheme] = useStored(theme);
	const [threads, setThreads] = useStored(threadList);
	return (
		<RowList>
			<ChoiceRow
				label={messages.theme}
				onPick={setTheme}
				options={THEMES.map((value) => ({ value, label: messages.themes[value] }))}
				value={chosen}
			/>
			<TextSizeRow />
			<SwitchRow
				checked={threads}
				description={messages.threadListMeans}
				label={messages.threadList}
				onChange={setThreads}
			/>
			<PiThemeRow />
		</RowList>
	);
}

/** pi's built-in themes, by the name the setting holds. */
const BUILT_IN = ["system", "dark", "light"] as const;

/**
 * The theme pi's `theme` setting comes to here, among `names`: of a light and dark pair the dark one, as the app has
 * no terminal to ask; a theme pi doesn't know is its `system` theme, as in pi.
 */
function themeInUse(setting: unknown, names: readonly string[]): string {
	const named = typeof setting === "string" ? (setting.split("/").at(-1) ?? "") : "";
	return names.includes(named) ? named : "system";
}

/** pi's theme (see the file's head): the built-in ones, then those pi loads for the folder the modal stands over. */
function PiThemeRow() {
	const server = useServer();
	const settings = usePiSettings();
	const info = useInfo();
	const cwd = useSettingsFolder().cwd ?? info?.home;
	const [custom, setCustom] = useState<string[]>([]);
	useEffect(() => {
		if (cwd === undefined) return;
		let gone = false;
		server.call("global.resources", { cwd }).then(
			({ resources }) => {
				if (!gone) setCustom(resources.filter(({ kind }) => kind === "theme").map(({ name }) => name));
			},
			// Without them the built-in themes are still there to pick.
			() => {},
		);
		return () => {
			gone = true;
		};
	}, [server, cwd]);
	if (settings === undefined) return null;
	const names = [...BUILT_IN, ...custom.filter((name) => !BUILT_IN.some((builtIn) => builtIn === name))];
	return (
		<PickRow
			description={messages.piThemeHint}
			label={messages.piTheme}
			onPick={async (name) => {
				await saveSetting(server, "theme", name, "global", undefined);
				await rereadPiSettings(server);
			}}
			options={names.map((name) => ({
				value: name,
				label:
					BUILT_IN.find((builtIn) => builtIn === name) === undefined
						? name
						: messages.piThemes[name as (typeof BUILT_IN)[number]],
			}))}
			value={themeInUse(settings.theme, names)}
		/>
	);
}

/**
 * The text size, as a browser's zoom control has it: Smaller, the size as a percentage, Bigger, each a step of the
 * sizes the keys go through; Reset, while it isn't 100%, brings it back.
 */
function TextSizeRow() {
	const [size, setSize] = useStored(textSize);
	const at = TEXT_SIZES.indexOf(size);
	const smaller = TEXT_SIZES[at - 1];
	const bigger = TEXT_SIZES[at + 1];
	const smallerButton = useRef<HTMLButtonElement>(null);
	return (
		<ValueRow
			control={
				// biome-ignore lint/a11y/useSemanticElements: a fieldset would bring a box and a legend of its own.
				<div aria-label={messages.textSize} className={styles.steps} role="group">
					{size === 1 ? null : (
						<Button
							density="compact"
							hierarchy="tertiary"
							onClick={() => {
								setSize(1);
								// Reset leaves with the size it reset: the focus moves on to the steps.
								smallerButton.current?.focus();
							}}
						>
							{messages.resetTextSize}
						</Button>
					)}
					<IconButton
						aria-label={messages.smallerText}
						disabled={smaller === undefined}
						focusableWhenDisabled
						onClick={() => smaller !== undefined && setSize(smaller)}
						ref={smallerButton}
					>
						<RemoveIcon />
					</IconButton>
					<output className={styles.size}>{messages.percent(size)}</output>
					<IconButton
						aria-label={messages.biggerText}
						disabled={bigger === undefined}
						focusableWhenDisabled
						onClick={() => bigger !== undefined && setSize(bigger)}
					>
						<AddIcon />
					</IconButton>
				</div>
			}
			label={messages.textSize}
		/>
	);
}

defineSettingsSection({ id: "appearance", title: messages.appearance, icon: PaletteIcon, component: Appearance });
