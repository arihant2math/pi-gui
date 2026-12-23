// The built-in slash commands: what `/name args` typed in the composer runs instead of being sent. A registry, so a
// feature adds its command with one `defineSlashCommand`. A session's own commands (extension commands, prompt
// templates, skills) are not here: they are sent, and pi runs them.

import type { ConversationId } from "../../../protocol/session.ts";

/** Where a slash command was typed. */
export interface SlashCommandPlace {
	session: string;
	conversation: ConversationId;
}

/** A built-in slash command. */
export interface SlashCommand {
	/** Without the slash: "compact". */
	name: string;
	/** What it does, in a few words, for the suggestion list. */
	description: string;
	/** What it takes after its name, as the list hints it: "[instructions]". */
	argumentHint?: string;
	/** Runs it with what was typed after its name. A rejection shows above the field. */
	run(args: string, place: SlashCommandPlace): unknown;
	/** Completions of its argument for what is typed of it so far. */
	complete?(prefix: string, place: SlashCommandPlace): { value: string; description?: string }[];
}

const commands = new Map<string, SlashCommand>();

/** Adds a built-in slash command. Call it once per command, at a module's top level. */
export function defineSlashCommand(command: SlashCommand): SlashCommand {
	// One command per name: a second one would silently take the first one's place.
	if (commands.has(command.name)) throw new Error(`The slash command /${command.name} is defined twice`);
	commands.set(command.name, command);
	return command;
}

/** The built-in command of `name`. */
export function slashCommand(name: string): SlashCommand | undefined {
	return commands.get(name);
}

/** Every built-in command, by name. */
export function slashCommands(): SlashCommand[] {
	return [...commands.values()].sort((a, b) => a.name.localeCompare(b.name));
}
