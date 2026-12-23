// pi's settings that the tree, forking and Escape read: which entries the tree shows at first, what a double Escape
// in the empty composer opens, and whether leaving a branch asks for a summary. Read from `global.settings`, with
// pi's own defaults.

import { useEffect, useState } from "react";
import { useServer } from "../transport/server.ts";
import { TREE_FILTERS, type TreeFilter } from "./model/rows.ts";

/** pi's settings of the session tree. */
export interface TreeSettings {
	/** `treeFilterMode`: the filter the tree opens with. */
	readonly filter: TreeFilter;
	/** `doubleEscapeAction`: what Escape pressed twice in the empty composer does. */
	readonly doubleEscape: "tree" | "fork" | "none";
	/** `branchSummary.skipPrompt`: leave a branch without asking, and without a summary. */
	readonly skipPrompt: boolean;
}

/** pi's defaults. */
export const TREE_DEFAULTS: TreeSettings = { filter: "default", doubleEscape: "tree", skipPrompt: false };

/** The tree's settings among pi's merged ones; a value pi wouldn't take reads as its default. */
export function readTreeSettings(merged: Record<string, unknown>): TreeSettings {
	const filter = TREE_FILTERS.find((each) => each === merged.treeFilterMode);
	const twice = merged.doubleEscapeAction;
	const summary = merged.branchSummary as { skipPrompt?: unknown } | undefined;
	return {
		filter: filter ?? TREE_DEFAULTS.filter,
		doubleEscape: twice === "fork" || twice === "none" ? twice : TREE_DEFAULTS.doubleEscape,
		skipPrompt: summary?.skipPrompt === true,
	};
}

/**
 * The tree's settings for a session working in `cwd`, kept current; `undefined` until they are read. Settings that
 * can't be read are pi's defaults: the tree works without them.
 */
export function useTreeSettings(cwd: string): TreeSettings | undefined {
	const server = useServer();
	const [settings, setSettings] = useState<TreeSettings>();
	useEffect(() => {
		let gone = false;
		const read = () =>
			server.call("global.settings", { cwd }).then(
				({ merged }) => (gone ? undefined : setSettings(readTreeSettings(merged))),
				() => (gone ? undefined : setSettings((before) => before ?? TREE_DEFAULTS)),
			);
		read();
		const stop = server.on("global.changed", ({ what }) => {
			if (what === "settings") read();
		});
		return () => {
			gone = true;
			stop();
		};
	}, [server, cwd]);
	return settings;
}
