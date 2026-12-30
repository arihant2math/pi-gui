// The Appearance section of the settings modal: the theme and its accent, the text's and the code's size, the code's
// font and wrapping, less motion and the sidebar's form, which are this device's alone, and pi's own theme. pi's
// `theme` setting names a terminal theme; here it colors what extensions show (statuses, widgets) and exported
// sessions, never the app. "App colors" is pi's `system` theme, whose colors the page draws as its own in light and
// dark; Dark and Light are pi's built-in themes; the rest are the themes pi loads from the person's folder, the
// project's and packages. Each row is saved at once.

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { PaletteIcon } from "@earendil-works/elanor-icons-react/palette";
import { RemoveIcon } from "@earendil-works/elanor-icons-react/remove";
import { Button, IconButton } from "@earendil-works/elanor-react";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import {
	ACCENTS,
	type Accent,
	accent,
	CODE_SIZES,
	codeFont,
	codeSize,
	codeWrap,
	reduceMotion,
} from "../app/appearance.ts";
import { TEXT_SIZES, textSize } from "../app/text-size.tsx";
import { THEMES, theme } from "../app/theme.ts";
import { type Stored, useStored } from "../kit/stored.ts";
import { threadList } from "../rail/thread-list.ts";
import { useInfo } from "../stores/info.ts";
import { useServer } from "../transport/server.ts";
import styles from "./appearance.module.css";
import { useSettingsFolder } from "./folder.ts";
import { messages } from "./messages.ts";
import { rereadPiSettings, usePiSettings } from "./pi/pi-setting.ts";
import { saveSetting } from "./pi/use-settings.ts";
import { ChoiceRow, InputRow, PickRow, RowList, SwitchRow, ValueRow } from "./rows.tsx";
import { defineSettingsSection } from "./sections.ts";

function Appearance() {
	const [chosen, setTheme] = useStored(theme);
	const [threads, setThreads] = useStored(threadList);
	const [font, setFont] = useStored(codeFont);
	const [wrap, setWrap] = useStored(codeWrap);
	const [still, setStill] = useStored(reduceMotion);
	return (
		<RowList>
			<ChoiceRow
				label={messages.theme}
				onPick={setTheme}
				options={THEMES.map((value) => ({ value, label: messages.themes[value] }))}
				value={chosen}
			/>
			<AccentRow />
			<SizeRow
				bigger={messages.biggerText}
				label={messages.textSize}
				size={textSize}
				sizes={TEXT_SIZES}
				smaller={messages.smallerText}
			/>
			<InputRow
				description={messages.codeFontMeans}
				label={messages.codeFont}
				onChange={(value) => setFont(value.trim())}
				placeholder={messages.codeFontOwn}
				value={font}
			/>
			<SizeRow
				bigger={messages.biggerCode}
				label={messages.codeSize}
				size={codeSize}
				sizes={CODE_SIZES}
				smaller={messages.smallerCode}
			/>
			<SwitchRow checked={wrap} description={messages.codeWrapMeans} label={messages.codeWrap} onChange={setWrap} />
			<SwitchRow
				checked={still}
				description={messages.reduceMotionMeans}
				label={messages.reduceMotion}
				onChange={setStill}
			/>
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

/** The accent: a swatch for each, the chosen one ringed; they are one group of radio buttons. */
function AccentRow() {
	const [chosen, setChosen] = useStored(accent);
	const id = useId();
	return (
		<ValueRow
			control={
				<RadioGroup aria-labelledby={id} className={styles.swatches} onValueChange={setChosen} value={chosen}>
					{(Object.keys(ACCENTS) as Accent[]).map((name) => (
						<Radio.Root
							aria-label={messages.accents[name]}
							className={styles.swatch}
							key={name}
							style={{ "--swatch": `var(--primitive-color-${ACCENTS[name]}-500)` } as CSSProperties}
							title={messages.accents[name]}
							value={name}
						/>
					))}
				</RadioGroup>
			}
			label={<span id={id}>{messages.accent}</span>}
		/>
	);
}

/**
 * A size, as a browser's zoom control has it: Smaller, the size as a percentage, Bigger, each a step of `sizes`
 * (the text's: the ones its keys go through); Reset, while it isn't 100%, brings it back.
 */
function SizeRow({
	label,
	smaller: smallerLabel,
	bigger: biggerLabel,
	sizes,
	size: kept,
}: {
	label: string;
	/** What the two steps are called. */
	smaller: string;
	bigger: string;
	sizes: readonly number[];
	size: Stored<number>;
}) {
	const [size, setSize] = useStored(kept);
	const at = sizes.indexOf(size);
	const smaller = sizes[at - 1];
	const bigger = sizes[at + 1];
	const smallerButton = useRef<HTMLButtonElement>(null);
	return (
		<ValueRow
			control={
				// biome-ignore lint/a11y/useSemanticElements: a fieldset would bring a box and a legend of its own.
				<div aria-label={label} className={styles.steps} role="group">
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
						aria-label={smallerLabel}
						disabled={smaller === undefined}
						focusableWhenDisabled
						onClick={() => smaller !== undefined && setSize(smaller)}
						ref={smallerButton}
					>
						<RemoveIcon />
					</IconButton>
					<output className={styles.size}>{messages.percent(size)}</output>
					<IconButton
						aria-label={biggerLabel}
						disabled={bigger === undefined}
						focusableWhenDisabled
						onClick={() => bigger !== undefined && setSize(bigger)}
					>
						<AddIcon />
					</IconButton>
				</div>
			}
			label={label}
		/>
	);
}

defineSettingsSection({ id: "appearance", title: messages.appearance, icon: PaletteIcon, component: Appearance });
