// Which keys pressed in a terminal stay the app's. A terminal sends every key with Ctrl or Alt to its program (Ctrl+C,
// Ctrl+R, Alt+B), so a command bound with `ctrl` gives way to the program there. A key written with `mod` is the
// app's everywhere: on a Mac that is Cmd, which no terminal takes; elsewhere it is Ctrl, so Ctrl+K opens the command
// menu from a terminal too, and the program never sees it.

import { declaredCommands, handlerOf, keyBindings } from "../commands/commands.ts";
import { appleDevice, pressedOf, stepMatches } from "../commands/key-events.ts";
import { scopeChain } from "../commands/scope.ts";

/** Whether a command takes `event`, pressed in a terminal's field: the field then leaves it to the page's dispatcher. */
export function appTakes(event: KeyboardEvent): boolean {
	const apple = appleDevice();
	const pressed = pressedOf(event);
	const chain = scopeChain(document.activeElement);
	const bindings = keyBindings();
	return declaredCommands().some(
		(command) =>
			(bindings.get(command.id) ?? []).some(([first]) => first.mod && stepMatches(first, pressed, apple)) &&
			handlerOf(command, chain) !== undefined,
	);
}
