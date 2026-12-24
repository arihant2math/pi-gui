// Commands another area declares and handles (the model's and the thinking level's pages, the folder's trust, the
// command menu), run from a slash command here or from the rail's Search.

import { type Command, handlerOf } from "../commands/commands.ts";
import { runCommand } from "../commands/key-dispatch.ts";
import { scopeChain } from "../commands/scope.ts";

/** Runs `command` where it is handled from the focus; answers whether it was. */
export function runDeclared(command: Command): boolean {
	const handler = handlerOf(command, scopeChain(document.activeElement));
	if (handler === undefined) return false;
	runCommand(command, handler);
	return true;
}
