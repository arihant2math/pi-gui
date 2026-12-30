// The rest of the person's look, kept on this device as the theme and the text size are: the accent colour, the
// code's font and size, whether a long line of code wraps, and less motion than the device asks for. All of it is
// applied to `<html>`, where `page.css` and the code's styles read it.

import { useLayoutEffect } from "react";
import { stored, useStored } from "../kit/stored.ts";

/**
 * The accents, in the order they are offered, each with the brand's colour ramp it takes. Blue is the brand's own;
 * its coral red is left to what is dangerous.
 */
export const ACCENTS = {
	blue: "cerulian-blue",
	teal: "calamine-blue",
	green: "turquoise-green",
	yellow: "cream-yellow",
	violet: "amethyst-violet",
	graphite: "graphite",
} as const;

export type Accent = keyof typeof ACCENTS;

export const accent = stored<Accent>("pi-gui.accent", "blue", (raw) =>
	typeof raw === "string" && Object.hasOwn(ACCENTS, raw) ? (raw as Accent) : undefined,
);

/** The steps of a ramp `page.css` colours the accent's tokens with, as `--accent-<step>`. */
const ACCENT_STEPS = [60, 80, 100, 200, 300, 400, 420, 460, 500, 520, 540, 560, 580, 600, 640, 680, 740, 770, 800];

/** The font code is set in, as CSS names it (a family or a list of them); empty: the brand's. */
export const codeFont = stored("pi-gui.code-font", "", (raw) => (typeof raw === "string" ? raw : undefined));

/** The sizes a step of the code's size goes through: factors of the brand's. */
export const CODE_SIZES = [0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];

export const codeSize = stored("pi-gui.code-size", 1, (raw) =>
	typeof raw === "number" && CODE_SIZES.includes(raw) ? raw : undefined,
);

/** Whether a long line of code wraps; otherwise its block scrolls sideways. */
export const codeWrap = stored("pi-gui.code-wrap", true, (raw) => (typeof raw === "boolean" ? raw : undefined));

/** Whether motion is reduced also where the device doesn't ask for it. */
export const reduceMotion = stored("pi-gui.reduce-motion", false, (raw) =>
	typeof raw === "boolean" ? raw : undefined,
);

/** Applies the person's look for the page's life. */
export function AppearanceHold() {
	const [chosen] = useStored(accent);
	const [font] = useStored(codeFont);
	const [size] = useStored(codeSize);
	const [wrap] = useStored(codeWrap);
	const [still] = useStored(reduceMotion);
	useLayoutEffect(() => {
		const root = document.documentElement;
		const set = (property: string, value: string | undefined) =>
			value === undefined ? root.style.removeProperty(property) : root.style.setProperty(property, value);
		const ramp = chosen === "blue" ? undefined : ACCENTS[chosen];
		for (const step of ACCENT_STEPS) set(`--accent-${step}`, ramp && `var(--primitive-color-${ramp}-${step})`);
		if (ramp === undefined) delete root.dataset.accent;
		else root.dataset.accent = chosen;
		// A name CSS wouldn't take as it stands (one starting with a digit, say) is one family's, quoted.
		const family = CSS.supports("font-family", font) ? font : JSON.stringify(font);
		set("--semantic-font-family-code", font === "" ? undefined : `${family}, var(--primitive-font-family-mono)`);
		set("--code-scale", size === 1 ? undefined : String(size));
		root.toggleAttribute("data-code-unwrapped", !wrap);
		root.toggleAttribute("data-reduce-motion", still);
	}, [chosen, font, size, wrap, still]);
	return null;
}
