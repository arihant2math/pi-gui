// From Pi Roam (apps/roam/plugins/chrome/theme.tsx and remembered-theme.ts): the preference lives on this device
// alone, so the remembered theme is the theme.
//
// The person's theme: System, Light or Dark. Applied to `<html>` (`data-color-scheme`, what the tokens follow) with
// the browser's bar colour to match; System lets both follow the device. `public/theme-head.js` applies the same
// value before the first paint.

import { useLayoutEffect } from "react";
import { stored, useStored } from "../kit/stored.ts";

/** The person's appearance choice. */
export type Theme = "system" | "light" | "dark";

/** The theme's choices, in the order they are offered. */
export const THEMES: Theme[] = ["system", "light", "dark"];

/** The theme kept on this device. `theme-head.js` reads the same key. */
export const theme = stored<Theme>("pi-gui.theme", "system", (raw) =>
	raw === "system" || raw === "light" || raw === "dark" ? raw : undefined,
);

/** The browser's bar colour per theme: the brand's canvas. */
const THEME_COLORS = { light: "#fcfcfc", dark: "#1b1b1b" } as const;

/** Marks the `theme-color` tag the person's theme sets, ahead of the head's two by the device's scheme. */
const CHOSEN_THEME_COLOR = "data-chosen-theme-color";

/** Applies the person's theme for the page's life. */
export function ThemeHold() {
	const [chosen] = useStored(theme);
	useLayoutEffect(() => {
		const root = document.documentElement;
		if (chosen === "system") delete root.dataset.colorScheme;
		else root.dataset.colorScheme = chosen;
		showThemeColor(chosen);
	}, [chosen]);
	return null;
}

/** The bar colour for `chosen`: a tag of its own, first in the head, for Light or Dark; none for System. */
function showThemeColor(chosen: Theme): void {
	const tag = document.head.querySelector<HTMLMetaElement>(`meta[${CHOSEN_THEME_COLOR}]`);
	if (chosen === "system") {
		tag?.remove();
		return;
	}
	const color = tag ?? document.createElement("meta");
	color.name = "theme-color";
	color.content = THEME_COLORS[chosen];
	if (tag === null) {
		color.setAttribute(CHOSEN_THEME_COLOR, "");
		document.head.prepend(color);
	}
}
