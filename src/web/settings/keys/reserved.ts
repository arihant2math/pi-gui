// The keys a browser keeps for itself: a page never sees them pressed, so a command bound to one can't be run by it
// in a browser tab. On a Mac they are Cmd keys (pi's `ctrl+t` is the Control key there, which a page does get);
// elsewhere they are Ctrl keys.

import { stepIndexKey } from "../../commands/key-events.ts";
import { type KeySteps, parseKey } from "../../commands/key-names.ts";

/** New tab and window, close them, reopen one, the private window, and the keys that switch tabs. */
const SHARED = ["mod+t", "mod+n", "mod+w", "mod+shift+t", "mod+shift+n", "mod+shift+w", "ctrl+tab", "ctrl+shift+tab"];

const APPLE = [...SHARED, "mod+q"];

const OTHER = [...SHARED, "ctrl+pageUp", "ctrl+pageDown"];

function presses(keys: string[], apple: boolean): ReadonlySet<string> {
	return new Set(
		keys.flatMap((text) => {
			const parsed = parseKey(text);
			return parsed.kind === "key" ? [stepIndexKey(parsed.steps[0], apple)] : [];
		}),
	);
}

const APPLE_PRESSES = presses(APPLE, true);
const OTHER_PRESSES = presses(OTHER, false);

/** Whether a browser on this device (`apple`) keeps one of `steps` for itself. */
export function browserKeeps(steps: KeySteps, apple: boolean): boolean {
	const kept = apple ? APPLE_PRESSES : OTHER_PRESSES;
	return steps.some((step) => kept.has(stepIndexKey(step, apple)));
}
