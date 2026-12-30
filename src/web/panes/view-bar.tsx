// A session's views in the window's title row (`TitleTools`), over every pane: a button for each registered view, at
// the same place whatever is open. A press opens the view beside the conversation or brings it to the front; the
// button of a view in sight is marked, and a press on it closes the view. A view with a pane per target (a canvas) is a
// menu of its targets, there while it has some. From 48rem: a phone's row has no room, and its chips end with a "+".

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import type { ReactElement, ReactNode } from "react";
import { TitleTools } from "../app/frame.tsx";
import { keepFocus } from "../kit/keep-focus.ts";
import { Menu } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import { type PaneTarget, type PaneView, paneViews } from "./panes.ts";
import { paneId, panesInSight, viewOf } from "./session-layout.ts";
import tabs from "./tab-bar.module.css";
import { panesOf } from "./tree.ts";
import type { SessionLayout } from "./use-session-layout.ts";
import styles from "./view-bar.module.css";

/** The views of the session whose layout is `layout`; `targets` holds the targets of the views that have them. */
export function ViewBar({
	layout: { tree, focused, open, close },
	targets,
}: {
	layout: SessionLayout;
	targets: ReadonlyMap<string, readonly PaneTarget[]>;
}): ReactNode {
	const panes = panesOf(tree);
	const inSight = panesInSight(tree, focused, false);
	// The views with targets come and go: before the others, which so keep their places at the row's end.
	const views = paneViews().sort((a, b) => Number(targets.has(b.kind)) - Number(targets.has(a.kind)));
	return (
		<TitleTools>
			{/* biome-ignore lint/a11y/useSemanticElements: a group of buttons, not a form's fieldset */}
			<div aria-label={messages.views} className={styles.bar} data-view-bar="" role="group">
				{views.map((view) => {
					const { kind } = view;
					const own = targets.get(kind);
					const shown = panes.some((pane) => viewOf(pane).kind === kind && inSight.includes(pane));
					const mark = { "data-view": kind, "data-view-shown": shown ? "" : undefined };
					if (own === undefined) {
						// The pane of its kind already open, whatever its target (the Steps of a run).
						const pane = panes.find((each) => viewOf(each).kind === kind) ?? paneId(kind, undefined);
						return (
							<ViewButton
								key={kind}
								render={
									<IconButton
										{...mark}
										aria-pressed={shown}
										onClick={() => (shown ? close([pane]) : open(pane))}
										onMouseDown={keepFocus}
									/>
								}
								view={view}
							/>
						);
					}
					if (own.length === 0) return null;
					return (
						<Menu.Root key={kind}>
							<ViewButton render={<Menu.Trigger render={<IconButton {...mark} />} />} view={view} />
							<Menu.Portal>
								<Menu.Positioner align="end" sideOffset={4}>
									<Menu.Popup className={tabs.tabMenu} data-view-menu={kind}>
										{own.map(({ target, title }) => (
											<Menu.Item
												aria-current={inSight.includes(paneId(kind, target)) ? "true" : undefined}
												data-view-target={paneId(kind, target)}
												key={target}
												onClick={() => open(paneId(kind, target))}
												title={title}
											>
												{title}
											</Menu.Item>
										))}
									</Menu.Popup>
								</Menu.Positioner>
							</Menu.Portal>
						</Menu.Root>
					);
				})}
			</div>
		</TitleTools>
	);
}

/** A view's button, `render` drawn as its icon, named by its title in a tooltip. */
function ViewButton({ view: { title, icon: Icon = AddIcon }, render }: { view: PaneView; render: ReactElement }) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger aria-label={title} render={render}>
				<Icon />
			</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Positioner side="bottom">
					<Tooltip.Popup>{title}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
