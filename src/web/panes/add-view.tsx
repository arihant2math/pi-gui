// The end of a group's tabs (after Pi Roam's "+", apps/roam/plugins/coding/add-view.tsx): the registered views not
// open yet, a view with a pane per target (a canvas) as its targets not open yet. Spread out, in the conversation's
// group, each view is a button of its own at the band's end and a view with targets a menu of them; a band too narrow
// for that, and every other group, has a "+" opening one menu of them all. With every view open there is nothing to
// add, and nothing here.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import type { ReactElement, ReactNode } from "react";
import { Menu } from "../kit/overlays.ts";
import styles from "./add-view.module.css";
import { messages } from "./messages.ts";
import { type PaneTarget, type PaneView, paneViews } from "./panes.ts";
import { paneId } from "./session-layout.ts";
import type { PaneId } from "./tree.ts";

/** A view with something to add: itself (no `targets`), or its targets not open yet. */
type Addable = Pick<PaneView, "kind" | "title" | "icon"> & { targets?: readonly PaneTarget[] };

type OnAdd = (kind: string, target: string | undefined) => void;

/**
 * What a group's tabs end with: `open` holds the kinds of the views open in the grid and `panes` the panes, `targets`
 * the targets of the views that have them; `onAdd` opens the one picked.
 */
export function AddView({
	open,
	panes,
	targets,
	spread,
	onAdd,
}: {
	open: ReadonlySet<string>;
	panes: readonly PaneId[];
	targets: ReadonlyMap<string, readonly PaneTarget[]>;
	/** Each view a button of its own where the band has room, in place of the "+" alone. */
	spread: boolean;
	onAdd: OnAdd;
}): ReactNode {
	const views = paneViews().flatMap(({ kind, title, icon }): Addable[] => {
		const own = targets.get(kind)?.filter(({ target }) => !panes.includes(paneId(kind, target)));
		if (own === undefined) return open.has(kind) ? [] : [{ kind, title, icon }];
		return own.length === 0 ? [] : [{ kind, title, icon, targets: own }];
	});
	if (views.length === 0) return null;
	const plus = (
		<AddMenu onAdd={onAdd} views={views}>
			<Menu.Trigger render={<IconButton aria-label={messages.addView} data-pane-add="" />}>
				<AddIcon />
			</Menu.Trigger>
		</AddMenu>
	);
	if (!spread) return plus;
	return (
		<>
			<span className={styles.views}>
				{views.map((view) =>
					view.targets === undefined ? (
						<ViewButton
							key={view.kind}
							render={<IconButton data-pane-add-view={view.kind} onClick={() => onAdd(view.kind, undefined)} />}
							view={view}
						/>
					) : (
						<AddMenu key={view.kind} onAdd={onAdd} views={[view]}>
							<ViewButton render={<Menu.Trigger render={<IconButton />} />} view={view} />
						</AddMenu>
					),
				)}
			</span>
			<span className={styles.plus}>{plus}</span>
		</>
	);
}

/** A menu under its trigger (`children`), of what `views` have to add. */
function AddMenu({ views, onAdd, children }: { views: readonly Addable[]; onAdd: OnAdd; children: ReactNode }) {
	return (
		<Menu.Root>
			{children}
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4}>
					<Menu.Popup data-pane-add-menu="">
						{views.flatMap(({ kind, title, icon: Icon, targets = [{ target: undefined, title }] }) =>
							targets.map((each) => (
								<Menu.Item
									data-pane-add-item={paneId(kind, each.target)}
									icon={Icon === undefined ? undefined : <Icon />}
									key={paneId(kind, each.target)}
									onClick={() => onAdd(kind, each.target)}
								>
									{each.title}
								</Menu.Item>
							)),
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** A view's button, `render` drawn as its icon, named by its title in a tooltip. */
function ViewButton({ view: { title, icon: Icon = AddIcon }, render }: { view: Addable; render: ReactElement }) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger aria-label={title} render={render}>
				<Icon />
			</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Positioner>
					<Tooltip.Popup>{title}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
