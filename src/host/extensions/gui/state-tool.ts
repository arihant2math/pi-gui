// The gui_state tool: what the person's windows show of the session. Nothing of it is kept here: the pages are asked
// when the agent wants to know, and every page that follows the session answers, with nothing where the session is
// not on its screen. The host doesn't know how many pages follow it, so it waits a moment after each answer for the
// next one.

import { randomUUID } from "node:crypto";
import { Type } from "typebox";
import type { WindowState } from "../../../protocol/session.ts";
import type { HostContext } from "../../feature.ts";
import { type Tool, tool } from "./tool.ts";

/** How long the first page has to answer: after it, no page follows the session. */
const ANSWER_MS = 2000;

/** How long another window has to answer after one did. */
const OTHERS_MS = 150;

/** The windows of a host's session, as its pages say when asked. */
export class Windows {
	private readonly host: HostContext;
	private readonly asked = new Map<string, (window: WindowState | null) => void>();

	constructor(host: HostContext) {
		this.host = host;
	}

	/** Ask the pages: the windows that show the session now, none when no page answers. */
	read(signal: AbortSignal): Promise<WindowState[]> {
		const id = randomUUID();
		const windows: WindowState[] = [];
		return new Promise((resolve) => {
			const done = () => {
				clearTimeout(timer);
				signal.removeEventListener("abort", done);
				this.asked.delete(id);
				resolve(windows);
			};
			let timer = setTimeout(done, ANSWER_MS);
			this.asked.set(id, (window) => {
				if (window !== null) windows.push(window);
				clearTimeout(timer);
				timer = setTimeout(done, OTHERS_MS);
			});
			signal.addEventListener("abort", done, { once: true });
			this.host.emit({ type: "gui_state", id });
		});
	}

	/** A page's answer to the question `id`; one that comes too late is dropped. */
	answer(id: string, window: WindowState | null): void {
		this.asked.get(id)?.(window);
	}
}

const Pane = Type.Object({
	pane: Type.String(),
	target: Type.Optional(Type.String()),
	visible: Type.Boolean(),
	focused: Type.Boolean(),
	selection: Type.Optional(Type.String()),
});

const Window = Type.Object({ visible: Type.Boolean(), focused: Type.Boolean(), panes: Type.Array(Pane) });

/** The gui_state tool over a session's windows. */
export function stateTool(windows: Windows): Tool {
	return tool({
		name: "gui_state",
		description:
			'What the person\'s window shows of this session now: { windows: [{ visible, focused, panes: [{ pane, target?, visible, focused, selection? }] }] }. Use it to learn what the person looks at before you refer to it or open something, and what "this" means when they selected text in a canvas. `windows` has one entry per window with this session on its screen, and none when no window shows it: then nobody sees its panes. A window is `visible` unless it is minimized or a tab in the background, and `focused` while it has the keyboard. `panes` are the session\'s open panes in that window: `pane` is "conversation" or a pane as `open` names it, and `target` says which one where a pane shows one of several (a canvas id, a subagent id). A pane is `visible` while it is in sight in its window, not behind another tab, and `focused` when it is the one that window\'s keys go to. `selection` is the text the person last selected in a visible markdown, code or diff canvas; it stays while they write their message, and goes when they press in that canvas, select text elsewhere, or the selected text changes.',
		input: Type.Object({}),
		output: Type.Object({ windows: Type.Array(Window) }),
		readOnly: true,
		run: async (_args, signal) => ({ windows: await windows.read(signal) }),
	});
}
