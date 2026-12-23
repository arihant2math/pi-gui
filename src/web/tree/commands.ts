// The commands of the session tree, of forking, cloning and compacting. Those that pi has as actions carry pi's ids,
// so pi's `keybindings.json` rebinds them. The session's own (Show session tree, Fork…, Clone session, Compact
// context…) are handled while a session shows (`session-handlers.tsx`); the tree's own only inside the Tree pane.

import { AccountTreeIcon } from "@earendil-works/elanor-icons-react/account-tree";
import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { CompressIcon } from "@earendil-works/elanor-icons-react/compress";
import { type Command, defineCommand } from "../commands/commands.ts";
import { messages } from "./messages.ts";
import type { TreeFilter } from "./model/rows.ts";

/** Show session tree: opens the Tree pane. pi's `/tree`. */
export const ShowTree = defineCommand({
	id: "app.session.tree",
	title: messages.showTree,
	icon: AccountTreeIcon,
	searchTerms: ["Branches", "Navigate"],
});

/** Fork…: picks a message of the person's to start a new session before. pi's `/fork`. */
export const ForkSession = defineCommand({ id: "app.session.fork", title: messages.fork, icon: CallSplitIcon });

/** Clone session: copies the session at its current position. pi's `/clone`. */
export const CloneSession = defineCommand({ id: "session-clone", title: messages.clone, searchTerms: ["Duplicate"] });

/** Compact context…: compacts now, to instructions where given. pi's `/compact`. */
export const CompactContext = defineCommand({
	id: "session-compact",
	title: messages.compact,
	icon: CompressIcon,
	searchTerms: ["Summarize"],
});

/** The key of each filter: it sets the filter, or the default one when the filter is on already. */
export const SetFilter: Readonly<Record<TreeFilter, Command>> = {
	default: defineCommand({ id: "app.tree.filter.default", title: messages.filterDefault, keys: ["ctrl+d"] }),
	"no-tools": defineCommand({ id: "app.tree.filter.noTools", title: messages.filterNoTools, keys: ["ctrl+t"] }),
	"user-only": defineCommand({ id: "app.tree.filter.userOnly", title: messages.filterUserOnly, keys: ["ctrl+u"] }),
	"labeled-only": defineCommand({
		id: "app.tree.filter.labeledOnly",
		title: messages.filterLabeledOnly,
		keys: ["ctrl+l"],
	}),
	all: defineCommand({ id: "app.tree.filter.all", title: messages.filterAll, keys: ["ctrl+a"] }),
};

/** The next filter of pi's cycle. */
export const NextFilter = defineCommand({
	id: "app.tree.filter.cycleForward",
	title: messages.filterNext,
	keys: ["ctrl+o"],
});

/** The previous filter of pi's cycle. */
export const PreviousFilter = defineCommand({
	id: "app.tree.filter.cycleBackward",
	title: messages.filterPrevious,
	keys: ["ctrl+shift+o"],
});

/** Fold the branch at the cursor, or go up to the start of its segment. */
export const FoldOrUp = defineCommand({
	id: "app.tree.foldOrUp",
	title: messages.foldOrUp,
	keys: ["alt+left", "ctrl+left"],
});

/** Unfold the branch at the cursor, or go down to the next branch point. */
export const UnfoldOrDown = defineCommand({
	id: "app.tree.unfoldOrDown",
	title: messages.unfoldOrDown,
	keys: ["alt+right", "ctrl+right"],
});

/** Edit the label of the entry at the cursor. */
export const EditLabel = defineCommand({
	id: "app.tree.editLabel",
	title: messages.editLabelCommand,
	keys: ["shift+l"],
});

/** Show or hide when each label was set. */
export const ToggleLabelTimes = defineCommand({
	id: "app.tree.toggleLabelTimestamp",
	title: messages.toggleLabelTimes,
	keys: ["shift+t"],
});

/** Copy the text of the entry at the cursor. pi's key for it is its Copy's, `ctrl+x`. */
export const CopyEntry = defineCommand({ id: "tree-copy-entry", title: messages.copyEntry, keys: ["ctrl+x", "mod+c"] });
