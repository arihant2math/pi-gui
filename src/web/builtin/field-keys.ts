// pi's keys that belong to its editor, taken where the page's message field has the focus: Shift+Tab goes to the next
// thinking level, Control+C clears the message, Control+D on an empty message closes the session. Elsewhere on the
// page those keys keep their own meaning (Shift+Tab moves the focus), so no handler is mounted for their commands
// and the command menu doesn't list them; each has the id of pi's action, so pi's `keybindings.json` rebinds it.

import type { KeyboardEvent } from "react";
import { type Command, type CommandHandler, defineCommand } from "../commands/commands.ts";
import { isControlCopy } from "../commands/copy-key.ts";
import { runCommand } from "../commands/key-dispatch.ts";
import { appleDevice, isImeKey, pressedOf, pressedStep } from "../commands/key-events.ts";
import { conversationDraft, isKeyOf, toText } from "../conversation/index.ts";
import { messages } from "./messages.ts";
import { setLevel } from "./model.ts";
import { nextLevel } from "./model-match.ts";
import { quit } from "./sessions.ts";
import { worldOf } from "./world.ts";

const CycleThinking: Command = defineCommand({ id: "app.thinking.cycle", title: messages.cycleThinking });
const ClearDraft: Command = defineCommand({ id: "app.clear", title: messages.clearDraft });
const Exit: Command = defineCommand({ id: "app.exit", title: messages.exit });

/** Whether `event` is Control+C where that is the browser's Copy, which it stays. */
function isCopy(event: KeyboardEvent): boolean {
	const apple = appleDevice();
	return isControlCopy([pressedStep(pressedOf(event.nativeEvent), apple)], apple);
}

/**
 * Whether the open @ or / list at the caret took `event`. Elanor says so on the native event alone: React's copied
 * `defaultPrevented` before. Its editor prevents Ctrl/Cmd+B, I, U, Z and Ctrl+Y there too, which may be field keys all
 * the same; the list takes no key with one of these modifiers.
 */
function listTook({ nativeEvent: native }: KeyboardEvent): boolean {
	return native.defaultPrevented && !native.ctrlKey && !native.metaKey && !native.altKey;
}

/**
 * For the `onKeyDown` of what holds a session's main conversation: runs the message field's key that `event` is, if
 * it is one. A key it takes is prevented, so the page's dispatcher and the browser leave it alone.
 */
export function onFieldKey(event: KeyboardEvent, session: string): void {
	if (event.defaultPrevented || listTook(event) || isImeKey(event.nativeEvent)) return;
	if (!(event.target instanceof Element) || event.target.closest("[data-composer-field]") === null) return;
	const draft = conversationDraft(session, "main");
	const take = (command: Command, run: CommandHandler) => {
		event.preventDefault();
		runCommand(command, run);
	};
	if (isKeyOf(CycleThinking, event)) {
		take(CycleThinking, () => {
			const world = worldOf(session);
			const state = world.state()?.session;
			const next = state === undefined ? undefined : nextLevel(state.thinkingLevel, state.thinkingLevels);
			if (next === undefined) throw new Error(messages.noThinking);
			return setLevel(world, next);
		});
	} else if (isKeyOf(ClearDraft, event) && !isCopy(event)) {
		take(ClearDraft, () => draft.write([]));
	} else if (isKeyOf(Exit, event) && toText(draft.read()) === "") {
		take(Exit, () => quit(worldOf(session)));
	}
}
