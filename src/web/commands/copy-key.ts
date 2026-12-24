// The browser's Copy where it is Control+C, which pi's editor clears the message with: off a Mac that key is never
// Clear message, whatever `keybindings.json` says. Any other key bound to the command is.

import { stepIndexKey } from "./key-events.ts";
import type { KeyStep, KeySteps } from "./key-names.ts";

const COPY: KeyStep = {
	mod: true,
	ctrl: false,
	alt: false,
	shift: false,
	super: false,
	key: { kind: "name", name: "c" },
};

/** Whether `steps` is Control+C on a device where that is Copy (not `apple`). */
export function isControlCopy(steps: KeySteps, apple: boolean): boolean {
	return !apple && steps.length === 1 && stepIndexKey(steps[0], apple) === stepIndexKey(COPY, apple);
}
