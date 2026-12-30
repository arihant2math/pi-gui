// The "+" after a group's tabs (after Pi Roam's, apps/roam/plugins/coding/add-view.tsx): a menu of the registered
// views not open yet, a view with a pane per target (a canvas) as its targets not open yet. With every view open
// there is nothing to add, and no "+".

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { IconButton } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { Menu } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import { type PaneTarget, paneViews } from "./panes.ts";
import { paneId } from "./session-layout.ts";
import type { PaneId } from "./tree.ts";

/**
 * The "+" of a group: `open` holds the kinds of the views open in the grid and `panes` the panes, `targets` the
 * targets of the views that have them; `onAdd` opens the one picked.
 */
export function AddView({
	open,
	panes,
	targets,
	onAdd,
}: {
	open: ReadonlySet<string>;
	panes: readonly PaneId[];
	targets: ReadonlyMap<string, readonly PaneTarget[]>;
	onAdd: (kind: string, target: string | undefined) => void;
}): ReactNode {
	const views = paneViews().flatMap(({ kind, title, icon }) => {
		const own = targets.get(kind);
		if (own === undefined)
			return open.has(kind) ? [] : [{ kind, target: undefined as string | undefined, title, icon }];
		return own
			.filter(({ target }) => !panes.includes(paneId(kind, target)))
			.map(({ target, title }) => ({ kind, target, title, icon }));
	});
	if (views.length === 0) return null;
	return (
		<Menu.Root>
			<Menu.Trigger render={<IconButton aria-label={messages.addView} data-pane-add="" />}>
				<AddIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4}>
					<Menu.Popup data-pane-add-menu="">
						{views.map(({ kind, target, title, icon: Icon }) => (
							<Menu.Item
								data-pane-add-item={paneId(kind, target)}
								icon={Icon === undefined ? undefined : <Icon />}
								key={paneId(kind, target)}
								onClick={() => onAdd(kind, target)}
							>
								{title}
							</Menu.Item>
						))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
