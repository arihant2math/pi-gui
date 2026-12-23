// From Pi Roam (apps/roam/plugins/layout/tab-menu.tsx), the desktop's menu alone, its tabs by title without icons
// (Chat has none to line up with); its close rules are in close-actions.ts.
//
// The ⋯ at the end of a group's tabs: the tabs in strip order, including the ones in sight, the one shown marked, then
// the shown tab's close actions, the same ones as a right-click on it.

import { MoreHorizIcon } from "@earendil-works/elanor-icons-react/more-horiz";
import { IconButton } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { Menu } from "../kit/overlays.ts";
import { closeActions } from "./close-actions.ts";
import { messages } from "./messages.ts";
import type { Pane } from "./pane.ts";
import styles from "./tab-bar.module.css";
import type { PaneId } from "./tree.ts";

/** A group's ⋯ (see the file's head); nothing where there is nothing to choose or close: a single permanent tab. */
export function TabMenu(props: {
	tabs: readonly Pane[];
	shown: PaneId;
	onShow: (pane: PaneId) => void;
	onClose: (panes: readonly PaneId[]) => void;
}): ReactNode {
	const { tabs, shown } = props;
	if (tabs.length === 1 && !tabs[0].closable) return null;
	return (
		<Menu.Root>
			<Menu.Trigger
				render={<IconButton aria-label={messages.tabActions} className={styles.menu} data-pane-group-menu="" />}
			>
				<MoreHorizIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup className={styles.tabMenu} data-pane-menu={shown}>
						{tabs.length > 1 ? <TabChoices {...props} /> : null}
						<CloseItems onClose={props.onClose} pane={shown} tabs={tabs} />
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** The group's tabs to pick from, then a line where close actions follow. Built only while the popup is mounted. */
function TabChoices({ tabs, shown, onShow }: { tabs: readonly Pane[]; shown: PaneId; onShow: (pane: PaneId) => void }) {
	return (
		<>
			{tabs.map(({ pane, title }) => (
				<Menu.Item
					aria-current={pane === shown ? "true" : undefined}
					data-pane-pick={pane}
					key={pane}
					onClick={() => onShow(pane)}
					title={title}
				>
					{title}
				</Menu.Item>
			))}
			{closeActions(tabs, shown).length > 0 ? <Menu.Separator className={styles.separator} /> : null}
		</>
	);
}

/** The close actions of tab `pane` as menu items, for a group's ⋯ and a tab's context menu alike. */
export function CloseItems({
	tabs,
	pane,
	onClose,
}: {
	tabs: readonly Pane[];
	pane: PaneId;
	onClose: (panes: readonly PaneId[]) => void;
}): ReactNode {
	return closeActions(tabs, pane).map((action) => (
		<Menu.Item data-pane-close-action={action.kind} key={action.kind} onClick={() => onClose(action.closes)}>
			{messages[action.kind]}
		</Menu.Item>
	));
}
