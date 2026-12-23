// The "+" after a group's tabs (after Pi Roam's, apps/roam/plugins/coding/add-view.tsx): a menu of the registered
// views not open yet. With every view open there is nothing to add, and no "+".

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { IconButton } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { Menu } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import { paneViews } from "./panes.ts";

/** The "+" of a group: `open` holds the kinds of the views open in the grid, `onAdd` opens the one picked. */
export function AddView({ open, onAdd }: { open: ReadonlySet<string>; onAdd: (kind: string) => void }): ReactNode {
	const views = paneViews().filter((view) => !open.has(view.kind));
	if (views.length === 0) return null;
	return (
		<Menu.Root>
			<Menu.Trigger render={<IconButton aria-label={messages.addView} data-pane-add="" />}>
				<AddIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4}>
					<Menu.Popup data-pane-add-menu="">
						{views.map(({ kind, title, icon: Icon }) => (
							<Menu.Item
								data-pane-add-item={kind}
								icon={Icon === undefined ? undefined : <Icon />}
								key={kind}
								onClick={() => onAdd(kind)}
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
