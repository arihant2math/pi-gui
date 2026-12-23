// The composer's keys as commands (after Pi Roam's plugins/transcript/composer-keys.ts): each has the id of pi's own
// action, so pi's `keybindings.json` rebinds it. The composer listens for Send, New line and Queue itself, in its
// field's `onKeyDown`, as their meaning depends on its state (an open list at the caret takes Enter first), and no
// handler is mounted for them: a key that isn't the field's never sends, and the command menu doesn't list them. Stop
// and Edit queued messages are handled by the composer wherever the focus is in its conversation.

import type { KeyboardEvent } from "react";
import { type Command, defineCommand, keyBindings } from "../../commands/commands.ts";
import { appleDevice, pressedOf, stepMatches } from "../../commands/key-events.ts";
import { messages } from "./messages.ts";

/** Send: the message, steering a run that goes on. */
export const Send: Command = defineCommand({
	id: "tui.input.submit",
	title: messages.sendCommand,
	keys: ["enter"],
});

/** New line: a line break in the message. */
export const NewLine: Command = defineCommand({
	id: "tui.input.newLine",
	title: messages.newLineCommand,
	keys: ["shift+enter", "ctrl+j"],
});

/** Queue: the message, kept until the run ended. */
export const Queue: Command = defineCommand({
	id: "app.message.followUp",
	title: messages.queueCommand,
	keys: ["alt+enter"],
});

/** Stop: the run, or what else goes on (a retry's wait, a compaction, the person's own command). */
export const Stop: Command = defineCommand({
	id: "app.interrupt",
	title: messages.stopCommand,
	keys: ["escape"],
});

/** Edit queued messages: every queued message back into the draft. */
export const Dequeue: Command = defineCommand({
	id: "app.message.dequeue",
	title: messages.dequeueCommand,
	keys: ["alt+up"],
});

/** Whether `event` is one of `command`'s keys in effect. A two-step key is the dispatcher's, never a field's. */
export function isKeyOf(command: Command, event: KeyboardEvent): boolean {
	const pressed = pressedOf(event.nativeEvent);
	const apple = appleDevice();
	return (keyBindings().get(command.id) ?? []).some(
		(steps) => steps.length === 1 && stepMatches(steps[0], pressed, apple),
	);
}
