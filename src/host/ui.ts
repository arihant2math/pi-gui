// What extensions reach through `ctx.ui`: questions go to the person, and what an extension puts on the screen becomes
// the `ui` field of the session's state.
//
// The model is pi's RPC mode: everything that needs a terminal does nothing, and `custom()` answers nothing. Beyond RPC
// mode, widgets built from pi-tui components are drawn off screen, and the working-message setters reach the page.
//
// pi copies the context's own properties into an object of its own, so the context is a plain object of closures: a
// class's methods would not survive the copy.

import type { ExtensionUIContext, ExtensionWidgetOptions, Theme } from "@earendil-works/pi-coding-agent";
import type { Component, TUI } from "@earendil-works/pi-tui";
import type { ExtensionUi, StyledText, UiResponse } from "../protocol/session.ts";
import { styled } from "./ansi.ts";
import type { HostContext } from "./feature.ts";
import { theme } from "./theme.ts";

type WidgetComponent = Component & { dispose?(): void };
type WidgetFactory = (tui: TUI, theme: Theme) => WidgetComponent;

interface Widget {
	placement: "aboveEditor" | "belowEditor";
	lines: StyledText[];
	component: WidgetComponent | undefined;
}

/** The columns a component widget is drawn at. */
const WIDGET_WIDTH = 80;

// How long changes gather before the page is told. An extension may animate the title many times a second
// (pi-ghostty spins it), which no page needs to follow.
const SOON = 50;
const TITLE_PACE = 1000;

/** The extension UI of one host. */
export interface Ui {
	/** What pi hands to extensions as `ctx.ui`. */
	context: ExtensionUIContext;
	/** What extensions have on the screen now. */
	read(): ExtensionUi;
	/** Forget everything extensions put up: their session is gone, or they are loaded anew. */
	reset(): void;
	/** What the composer holds, as the page last said; extensions read it with `getEditorText`. */
	setDraft(text: string): void;
}

/** The extension UI that asks through `host` and shows through its state. */
export function createUi(host: Pick<HostContext, "ask" | "emit" | "notify" | "patchState">): Ui {
	const statuses = new Map<string, StyledText>();
	const widgets = new Map<string, Widget>();
	let title: string | undefined;
	let workingMessage: string | undefined;
	let workingVisible = true;
	let hiddenThinkingLabel: string | undefined;
	let toolsExpanded = false;
	let draft = "";
	let timer: NodeJS.Timeout | undefined;
	let due = 0;

	const read = (): ExtensionUi => ({
		statuses: Object.fromEntries(statuses),
		widgets: [...widgets].map(([key, { placement, lines }]) => ({ key, placement, lines })),
		title,
		workingMessage,
		workingVisible,
		hiddenThinkingLabel,
	});

	/** Tell the page within `within` milliseconds, together with whatever else changes until then. */
	const changed = (within = SOON) => {
		if (timer && due <= Date.now() + within) return;
		clearTimeout(timer);
		due = Date.now() + within;
		timer = setTimeout(() => {
			timer = undefined;
			host.patchState({ ui: read() });
		}, within);
	};

	const draw = (key: string) => {
		const widget = widgets.get(key);
		if (!widget?.component) return;
		widget.lines = widget.component.render(WIDGET_WIDTH).map(styled);
		changed();
	};

	const text = (response: UiResponse) =>
		response.kind === "value" && typeof response.value === "string" ? response.value : undefined;

	const context: ExtensionUIContext = {
		select: async (title, options, opts) => text(await host.ask({ kind: "select", title, options }, opts)),
		confirm: async (title, message, opts) => {
			const response = await host.ask({ kind: "confirm", title, message }, opts);
			return response.kind === "value" && response.value === true;
		},
		input: async (title, placeholder, opts) =>
			text(await host.ask({ kind: "input", title, placeholder, secret: false }, opts)),
		editor: async (title, prefill = "") => text(await host.ask({ kind: "editor", title, prefill })),
		notify: (message, type) => host.notify(message, type),

		setStatus(key, value) {
			if (value === undefined) statuses.delete(key);
			else statuses.set(key, styled(value));
			changed();
		},
		setWidget(key: string, content: string[] | WidgetFactory | undefined, options?: ExtensionWidgetOptions) {
			widgets.get(key)?.component?.dispose?.();
			widgets.delete(key);
			const placement = options?.placement ?? "aboveEditor";
			if (Array.isArray(content)) {
				widgets.set(key, { placement, lines: content.map(styled), component: undefined });
			} else if (content) {
				// A component only ever asks its screen to draw again.
				const screen = { requestRender: () => draw(key) } as unknown as TUI;
				widgets.set(key, { placement, lines: [], component: content(screen, theme) });
				draw(key);
			}
			changed();
		},
		setTitle(value) {
			title = value;
			changed(TITLE_PACE);
		},
		setWorkingMessage(message) {
			workingMessage = message;
			changed();
		},
		setWorkingVisible(visible) {
			workingVisible = visible;
			changed();
		},
		setHiddenThinkingLabel(label) {
			hiddenThinkingLabel = label;
			changed();
		},

		setEditorText(value) {
			draft = value;
			host.emit({ type: "editor", op: "set", text: value });
		},
		pasteToEditor(value) {
			draft += value;
			host.emit({ type: "editor", op: "paste", text: value });
		},
		getEditorText: () => draft,

		theme,
		getToolsExpanded: () => toolsExpanded,
		setToolsExpanded(expanded) {
			toolsExpanded = expanded;
		},

		custom: async () => undefined as never,
		onTerminalInput: () => () => {},
		setWorkingIndicator() {},
		setFooter() {},
		setHeader() {},
		addAutocompleteProvider() {},
		setEditorComponent() {},
		getEditorComponent: () => undefined,
		getAllThemes: () => [],
		getTheme: () => undefined,
		setTheme: () => ({ success: false, error: "pi-gui has its own appearance settings." }),
	};

	return {
		context,
		read,
		reset() {
			clearTimeout(timer);
			timer = undefined;
			for (const widget of widgets.values()) widget.component?.dispose?.();
			statuses.clear();
			widgets.clear();
			title = undefined;
			workingMessage = undefined;
			workingVisible = true;
			hiddenThinkingLabel = undefined;
		},
		setDraft(value) {
			draft = value;
		},
	};
}
