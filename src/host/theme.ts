// pi's process-wide theme, which extensions read through `ctx.ui.theme` to colour their text.
//
// pi exports `initTheme` but neither the theme it sets nor the rest of what its terminal does with the `theme`
// setting, so those come from pi's own module by path. Node gives both imports the same module, so this is the theme
// `initTheme` fills.

import { type AgentSession, initTheme } from "@earendil-works/pi-coding-agent";
import { setCapabilityOverrides } from "@earendil-works/pi-tui";
import {
	resolveThemeSetting,
	setRegisteredThemes,
	theme,
} from "../../node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js";

// No terminal is there to ask what it can show. Colours are written in 24 bits so that a theme's own survive the way
// to the page, and nothing writes inline images or links, which only a terminal understands.
setCapabilityOverrides({ trueColor: true, images: null, hyperlinks: false });

/**
 * Use the theme pi's `theme` setting names for `session`, as pi's terminal does. Where pi would look at the terminal,
 * there is none: of a light and dark pair the dark one is used, and the "system" theme (no setting, or a theme that
 * does not load) writes the sixteen basic colours, which the page draws in colours of its own.
 */
export function followTheme(session: AgentSession): void {
	setRegisteredThemes(session.resourceLoader.getThemes().themes);
	initTheme(resolveThemeSetting(session.settingsManager.getThemeSetting(), "dark"));
}

export { theme };
