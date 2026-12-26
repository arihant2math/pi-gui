// The views a session can show in a pane beside its conversation: a registry, so a feature adds a view with one
// `definePane` in a file of its own, and the hook that opens one in the session being shown.

import { type ComponentType, createContext, use } from "react";

/** A view a session can show in a pane beside the conversation. */
export interface PaneView {
	kind: string;
	title: string;
	icon?: ComponentType;
	component: ComponentType<PaneProps>;
	/** Hide the view instead of unmounting it while another tab of its group shows (a terminal's scrollback). */
	keepMounted?: boolean;
	/** One pane a session, whatever its target: opening another target takes the place of the one open. */
	single?: boolean;
	/**
	 * For a view with one pane per target (a canvas): the hook answering the targets a session has, each with its
	 * pane's title. The "+" offers them in place of the view itself.
	 */
	useTargets?: (session: string) => readonly PaneTarget[];
	/**
	 * For a view that shows what the agent gave (a canvas): the text the person selected in its pane, whose element is
	 * `element`, for the agent to read (`gui_state`). No other view's selection reaches the agent.
	 */
	selection?: (element: HTMLElement) => string | undefined;
}

/** One target of a view with a pane per target, and what its pane is called. */
export interface PaneTarget {
	target: string;
	title: string;
}

/** What a pane's view is given. */
export interface PaneProps {
	session: string;
	/** What the opener passed, e.g. which run the Steps pane shows. */
	target: string | undefined;
	/** Whether the pane is in sight: false for a view kept mounted while another tab of its group shows. */
	shown: boolean;
}

const views = new Map<string, PaneView>();

/** Registers a pane view. Call it once per view, at a module's top level. */
export function definePane(view: PaneView): PaneView {
	views.set(view.kind, view);
	return view;
}

/** The view registered for `kind`. */
export function paneView(kind: string): PaneView | undefined {
	return views.get(kind);
}

/** Every registered view, in the order registered. */
export function paneViews(): PaneView[] {
	return [...views.values()];
}

/** The targets of every view that has them, by kind. */
export function usePaneTargets(session: string): ReadonlyMap<string, readonly PaneTarget[]> {
	const targets = new Map<string, readonly PaneTarget[]>();
	for (const view of views.values()) {
		if (view.useTargets === undefined) continue;
		// biome-ignore lint/correctness/useHookAtTopLevel: every view is registered before the page first draws, so the same hooks run in the same order each time.
		targets.set(view.kind, view.useTargets(session));
	}
	return targets;
}

/** How a session's layout is changed from inside it. */
export interface Panes {
	/** Open a pane of a kind, or bring the one already open to the front. */
	open(kind: string, target?: string): void;
	close(kind: string, target?: string): void;
}

/** The layout of the session being shown; outside a session frame, opening does nothing. */
export const PanesContext = createContext<Panes>({ open() {}, close() {} });

/** Open (or focus) a pane of a kind in the current session's layout. */
export function usePanes(): Panes {
	return use(PanesContext);
}
