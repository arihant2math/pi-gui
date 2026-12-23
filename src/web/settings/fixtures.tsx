// The settings modal's fixtures: Appearance, every row of the kit in a section of its own, an address naming no
// section, and a section that throws.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { DeleteIcon } from "@earendil-works/elanor-icons-react/delete";
import { KeyboardIcon } from "@earendil-works/elanor-icons-react/keyboard";
import { LanIcon } from "@earendil-works/elanor-icons-react/lan";
import { ShapesIcon } from "@earendil-works/elanor-icons-react/shapes";
import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { ConfirmPopover } from "../kit/confirm-popover.tsx";
import {
	ActionRow,
	CheckRow,
	ChoiceRow,
	FoldRow,
	InputRow,
	LoadFailed,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	SearchField,
	SwitchRow,
	TextRow,
	ValueRow,
} from "./rows.tsx";
import { type SettingsSection, settingsSections } from "./sections.ts";
import { SettingsModal, SettingsModalView } from "./settings-modal.tsx";

/** A write the server takes a moment over, then refuses. */
const refuse = () =>
	new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Couldn't save the setting. Try again.")), 300));

const LEVELS = ["off", "minimal", "low", "medium", "high"].map((value) => ({ value, label: value }));

function EveryRow() {
	const [query, setQuery] = useState("");
	const [quiet, setQuiet] = useState(true);
	const [read, setRead] = useState(true);
	const [steering, setSteering] = useState("one");
	const [level, setLevel] = useState("medium");
	const [shell, setShell] = useState("/bin/zsh");
	const [key, setKey] = useState("");
	const [open, setOpen] = useState(false);
	return (
		<>
			<SearchField onChange={setQuery} placeholder="Search settings" value={query} />
			<RowHeading>On and off</RowHeading>
			<RowList>
				<SwitchRow
					checked={quiet}
					description="Starts a session without the list of what was loaded."
					label="Quiet startup"
					onChange={setQuiet}
				/>
				<SwitchRow checked={false} label="Refuses when turned" onChange={refuse} />
				<SwitchRow checked disabled label="Set by the project" onChange={refuse} />
				<CheckRow checked={read} label="Read files" onChange={setRead} />
			</RowList>
			<RowHeading>Choices</RowHeading>
			<RowList>
				<ChoiceRow
					label="Steering"
					onPick={setSteering}
					options={[
						{ value: "one", label: "One at a time" },
						{ value: "all", label: "All" },
					]}
					value={steering}
				/>
				<PickRow label="Thinking level" onPick={setLevel} options={LEVELS} value={level} />
				<PickRow label="Refuses a pick" onPick={refuse} options={LEVELS} value="low" />
				<PickRow label="Default model" onPick={refuse} options={LEVELS} placeholder="Not chosen" value="" />
			</RowList>
			<RowHeading>Text</RowHeading>
			<RowList>
				<InputRow label="Shell" onChange={setShell} value={shell} />
				<InputRow label="API key" onChange={setKey} placeholder="Not set" secret value={key} />
				<InputRow label="Refuses an edit" onChange={refuse} value="8000" />
				<TextRow
					empty="No instructions"
					onChoose={() => {}}
					text="Answer briefly. Prefer small changes and say what was left undone. Never push to a remote unless asked, and ask before removing a file that is not tracked."
				/>
				<TextRow
					empty="No folder"
					text="/Users/ada/Library/Application Support/pi/agent/sessions/2026-01-14"
					whole
				/>
				<TextRow empty="No instructions" text="" />
			</RowList>
			<RowHeading>Values</RowHeading>
			<RowList>
				<ValueRow label="Version" value="0.67.2" />
				<ValueRow
					description="Used when a session starts."
					label="Model"
					onChoose={() => {}}
					value="claude-sonnet-4-5"
				/>
				<ValueRow
					control={
						<ConfirmPopover
							act="Sign out"
							onConfirm={refuse}
							text="Sessions using Anthropic stop until you sign in again."
							title="Sign out of Anthropic?"
							trigger={
								<Button density="compact" hierarchy="secondary">
									Sign out…
								</Button>
							}
						/>
					}
					description="Signed in"
					label="Anthropic"
				/>
				<ValueRow
					control={
						<Button density="compact" hierarchy="secondary">
							Sign in…
						</Button>
					}
					label="OpenAI"
					refused="Couldn't sign in. Try again."
				/>
			</RowList>
			<RowHeading>Actions</RowHeading>
			<RowList>
				<ValueRow href="/?settings=appearance" Icon={KeyboardIcon} label="Keyboard shortcuts" />
				<FoldRow count={2} Icon={LanIcon} label="Servers" onToggle={() => setOpen(!open)} open={open} />
				{open ? (
					<>
						<ValueRow Icon={LanIcon} label="github" value="12 tools" />
						<ValueRow Icon={LanIcon} label="linear" value="Not connected" />
					</>
				) : null}
				<ActionRow Icon={AddIcon} label="Add a server…" onChoose={() => {}} />
				<ActionRow danger Icon={DeleteIcon} label="Remove every server" onChoose={refuse} />
			</RowList>
			<RowHeading>Loading and failed</RowHeading>
			<RowNote>Loading…</RowNote>
			<LoadFailed onRetry={() => {}} text="Couldn't load the servers." />
		</>
	);
}

function Throws(): never {
	throw new Error("Cannot read properties of undefined (reading 'providers')");
}

/** The page's sections, then two of the fixtures' own in a group. */
const withKit = (): SettingsSection[] => [
	...settingsSections(),
	{ id: "rows", title: "Every row", icon: ShapesIcon, group: "Fixtures", component: EveryRow },
	{ id: "throws", title: "Throws", icon: DeleteIcon, group: "Fixtures", component: Throws },
];

defineFixture({
	id: "settings/appearance",
	render: () => (
		<FixtureWorld href="/?settings=appearance">
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/rows",
	render: () => (
		<FixtureWorld href="/?settings=rows">
			<SettingsModalView sections={withKit()} />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/unknown section",
	render: () => (
		<FixtureWorld href="/?settings=gone">
			<SettingsModal />
		</FixtureWorld>
	),
});

defineFixture({
	id: "settings/failed section",
	render: () => (
		<FixtureWorld href="/?settings=throws">
			<SettingsModalView sections={withKit()} />
		</FixtureWorld>
	),
});
