// From Pi Roam (apps/roam/plugins/commands/key-caps.tsx), reading this page's key bindings.
//
// A key drawn as key caps for people: Elanor's `KeyboardShortcut`, one `KeyboardKey` per key as this device writes
// it (`stepParts`): on a Mac its modifiers' signs and its key side by side (⇧ ⌘ T), elsewhere their names with "+"
// written between them (Ctrl + Shift + T). Each step is a group of its caps, the steps of a two-step key parted by a
// space. `FirstKeyCaps` draws a command's first key in effect (the command menu's rows).

import { KeyboardKey, KeyboardShortcut } from "@earendil-works/elanor-react";
import { Fragment } from "react";
import { type Command, keyBindings } from "./commands.ts";
import styles from "./key-caps.module.css";
import { appleDevice, stepParts } from "./key-events.ts";
import type { KeyStep, KeySteps } from "./key-names.ts";

/** `steps` as key caps on this device: one cap per key, a step's together. */
export function KeyCaps({ steps }: { steps: KeySteps }) {
	const apple = appleDevice();
	return (
		<KeyboardShortcut data-key-caps="">
			{steps.map((step, at) => (
				// A step's place is its identity: a key's steps never reorder.
				// biome-ignore lint/suspicious/noArrayIndexKey: the steps of one key, fixed
				<Fragment key={at}>
					{at === 0 ? null : " "}
					<StepCaps apple={apple} step={step} />
				</Fragment>
			))}
		</KeyboardShortcut>
	);
}

/** One step's caps: its modifiers in the device's order, then its key, the device's separator between them. */
function StepCaps({ step, apple }: { step: KeyStep; apple: boolean }) {
	const { modifiers, key, separator } = stepParts(step, apple);
	return (
		<span className={styles.step} data-key-step="">
			{modifiers.map((modifier) => (
				<Fragment key={modifier}>
					<KeyboardKey>{modifier}</KeyboardKey>
					{separator}
				</Fragment>
			))}
			<KeyboardKey>{key}</KeyboardKey>
		</span>
	);
}

/** The first key in effect for `command` as key caps; nothing without one. */
export function FirstKeyCaps({ command }: { command: Command }) {
	const first = keyBindings().get(command.id)?.[0];
	return first === undefined ? null : <KeyCaps steps={first} />;
}
