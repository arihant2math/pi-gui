// pi's two display keys, over the transcript's detail level. "Expand or collapse tool output" (Ctrl+O in pi) turns
// "Every step" on, and off again to the level it was at. "Toggle thinking" (Ctrl+T) goes between "With thinking" and
// "Standard", and saves pi's own `hideThinkingBlock` with it, as pi's key does, so a terminal follows.

import { defineCommand, useCommand } from "../commands/commands.ts";
import { type Detail, detailPreference, useDetail } from "../conversation/index.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import type { SessionWorld } from "./world.ts";

const ExpandTools = defineCommand({
	id: "app.tools.expand",
	title: messages.expandTools,
	searchTerms: ["Expand tool output", "Collapse tool output", "Detail level"],
});

const ToggleThinking = defineCommand({
	id: "app.thinking.toggle",
	title: messages.toggleThinking,
	searchTerms: ["Thinking blocks"],
});

const EVERY_STEP: Detail = 4;
const WITH_THINKING: Detail = 3;
const STANDARD: Detail = 2;

/** The level "Every step" was turned on from, for this page's life: where turning it off goes back to. */
let before: Detail | undefined;

function DetailKeys({ world }: { world: SessionWorld }) {
	const detail = useDetail();
	useCommand(ExpandTools, () => {
		if (detail !== EVERY_STEP) before = detail;
		detailPreference.write(detail === EVERY_STEP ? (before ?? STANDARD) : EVERY_STEP);
	});
	useCommand(ToggleThinking, () => {
		const hide = detail >= WITH_THINKING;
		detailPreference.write(hide ? STANDARD : WITH_THINKING);
		return world.server.call("global.setSetting", { key: "hideThinkingBlock", value: hide, scope: "global" });
	});
	return null;
}

defineSessionBuiltin({ view: DetailKeys });
