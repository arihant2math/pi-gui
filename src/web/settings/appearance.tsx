// The Appearance section of the settings modal: the theme, the text size and the sidebar's form. All are this device's alone and are
// saved at once.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { PaletteIcon } from "@earendil-works/elanor-icons-react/palette";
import { RemoveIcon } from "@earendil-works/elanor-icons-react/remove";
import { Button, IconButton } from "@earendil-works/elanor-react";
import { useRef } from "react";
import { TEXT_SIZES, textSize } from "../app/text-size.tsx";
import { THEMES, theme } from "../app/theme.ts";
import { useStored } from "../kit/stored.ts";
import { threadList } from "../rail/thread-list.ts";
import styles from "./appearance.module.css";
import { messages } from "./messages.ts";
import { ChoiceRow, RowList, SwitchRow, ValueRow } from "./rows.tsx";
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
		</RowList>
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
