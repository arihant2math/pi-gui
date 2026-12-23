// pi's process-wide theme, which extensions read through `ctx.ui.theme` to colour their text.
//
// pi exports `initTheme` but not the theme it sets, so the object comes from pi's own module by path. Node gives both
// imports the same module, so this is the theme `initTheme` fills.

import { initTheme } from "@earendil-works/pi-coding-agent";
import { setCapabilityOverrides } from "@earendil-works/pi-tui";
import { theme } from "../../node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js";

// No terminal is there to ask what it can show. Colours are written in 24 bits so that a theme's own survive the way
// to the page, and nothing writes inline images or links, which only a terminal understands.
setCapabilityOverrides({ trueColor: true, images: null, hyperlinks: false });
initTheme("dark");

export { theme };
