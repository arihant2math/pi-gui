// The pane grid's commands (after Pi Roam's, apps/roam/plugins/layout/pane-commands.tsx): each acts on the focused
// pane, and `use-pane-commands.ts` handles it only where it applies. Their keys are two steps behind `mod+;`, which
// types no character, so they are in reach from a text field and a terminal too.

import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { DockToRightIcon } from "@earendil-works/elanor-icons-react/dock-to-right";
import { type Command, defineCommand } from "../commands/commands.ts";
import { messages } from "./messages.ts";
import type { PaneDirection } from "./tree.ts";

/** Focus the pane in a direction, by direction. */
export const FocusPane: Readonly<Record<PaneDirection, Command>> = {
	left: defineCommand({ id: "panes.focus-left", title: messages.focusLeft, keys: ["mod+; left"] }),
	right: defineCommand({ id: "panes.focus-right", title: messages.focusRight, keys: ["mod+; right"] }),
	up: defineCommand({ id: "panes.focus-up", title: messages.focusUp, keys: ["mod+; up"] }),
	down: defineCommand({ id: "panes.focus-down", title: messages.focusDown, keys: ["mod+; down"] }),
};

/** Move the focused tab to the group in a direction, by direction. */
export const MovePane: Readonly<Record<PaneDirection, Command>> = {
	left: defineCommand({ id: "panes.move-left", title: messages.moveLeft, keys: ["mod+; shift+left"] }),
	right: defineCommand({ id: "panes.move-right", title: messages.moveRight, keys: ["mod+; shift+right"] }),
	up: defineCommand({ id: "panes.move-up", title: messages.moveUp, keys: ["mod+; shift+up"] }),
	down: defineCommand({ id: "panes.move-down", title: messages.moveDown, keys: ["mod+; shift+down"] }),
};

/** Split the focused tab off to the right. */
export const SplitRight = defineCommand({
	id: "panes.split-right",
	title: messages.splitRight,
	icon: DockToRightIcon,
	keys: ["mod+; \\"],
});

/** Split the focused tab off downward. */
export const SplitDown = defineCommand({ id: "panes.split-down", title: messages.splitDown, keys: ["mod+; -"] });

/** Close the focused tab. */
export const ClosePane = defineCommand({
	id: "panes.close",
	title: messages.closePane,
	icon: CloseIcon,
	keys: ["mod+; w"],
});

/** Show the focused pane's group alone, or end that. */
export const ZoomPane = defineCommand({ id: "panes.zoom", title: messages.zoomPane, keys: ["mod+; z"] });

/** The previous tab of the focused pane's group. */
export const PreviousTab = defineCommand({ id: "panes.previous-tab", title: messages.previousTab, keys: ["mod+; ["] });

/** The next tab of the focused pane's group. */
export const NextTab = defineCommand({ id: "panes.next-tab", title: messages.nextTab, keys: ["mod+; ]"] });

/** Go to the nth tab of the focused pane's group, the first to the ninth. */
export const GoToTab: readonly Command[] = Array.from({ length: 9 }, (_, at) =>
	defineCommand({ id: `panes.tab-${at + 1}`, title: messages.goToTab(at + 1), keys: [`mod+; ${at + 1}`] }),
);
