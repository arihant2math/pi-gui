// From Pi Roam (apps/roam/plugins/chrome/text-size.tsx): the commands are declared with this page's `defineCommand`,
// a held key doesn't repeat, and the steps are exported for the Appearance section.
//
// The page's text size: three commands, handled for the page's life. Bigger text and Smaller text (Cmd + and Cmd −,
// Ctrl off a Mac, with or without Shift; the numpad's + and − are the same keys; held, they go on) make the page's text
// and everything sized in rem bigger or smaller, as a browser's zoom does, and Actual text size (Cmd 0) brings it back.
// It scales the root font size, not the page's zoom, so CSS pixels stay the viewport's (the Mac app's safe areas are
// measured in them). The keys are the person's to change (the commands plugin's preference); the size is kept per
// device, in `localStorage`: a phone and a desktop want different sizes.

import { ArrowDownwardIcon } from "@earendil-works/elanor-icons-react/arrow-downward";
import { ArrowUpwardIcon } from "@earendil-works/elanor-icons-react/arrow-upward";
import { TitleIcon } from "@earendil-works/elanor-icons-react/title";
import { useLayoutEffect } from "react";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { stored, useStored } from "../kit/stored.ts";
import { messages } from "./messages.ts";

/** The sizes a step goes through, as browsers have them. */
export const TEXT_SIZES = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

/** The device's text size: a factor of the page's own. */
export const textSize = stored("pi-gui.text-size", 1, (raw) =>
	typeof raw === "number" && TEXT_SIZES.includes(raw) ? raw : undefined,
);

function apply(scale: number) {
	const root = document.documentElement;
	if (scale === 1) root.style.removeProperty("font-size");
	else root.style.fontSize = `${scale * 100}%`;
}

/** The step from `scale` one way (`by` 1 or −1), or back to 1 (`by` 0). */
function stepped(scale: number, by: -1 | 0 | 1): number {
	if (by === 0) return 1;
	const at = TEXT_SIZES.indexOf(scale);
	const index = Math.min(TEXT_SIZES.length - 1, Math.max(0, (at === -1 ? TEXT_SIZES.indexOf(1) : at) + by));
	return TEXT_SIZES[index] ?? 1;
}

/** Bigger text: a step bigger (Cmd + on a Mac, Ctrl + elsewhere, the numpad's + too). */
export const TextBigger = defineCommand({
	id: "text-bigger",
	title: messages.textBigger,
	icon: ArrowUpwardIcon,
	keys: ["mod+=", "mod+shift+="],
});

/** Smaller text: a step smaller. */
export const TextSmaller = defineCommand({
	id: "text-smaller",
	title: messages.textSmaller,
	icon: ArrowDownwardIcon,
	keys: ["mod+-", "mod+shift+-"],
});

/** Actual text size: back to the page's own. */
export const TextReset = defineCommand({
	id: "text-reset",
	title: messages.textReset,
	icon: TitleIcon,
	keys: ["mod+0"],
});

/** Applies the device's text size, follows a change of it from anywhere and handles the three commands. */
export function TextSizeHold() {
	const [scale, setScale] = useStored(textSize);
	// The size stays at the unmount: undone here it would rewrap the content before the next hold sets it again.
	useLayoutEffect(() => apply(scale), [scale]);
	useCommand(TextBigger, () => setScale(stepped(scale, 1)));
	useCommand(TextSmaller, () => setScale(stepped(scale, -1)));
	useCommand(TextReset, () => setScale(1));
	return null;
}
