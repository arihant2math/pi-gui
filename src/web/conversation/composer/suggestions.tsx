// The composer's lists at the caret (after Pi Roam's plugins/transcript/suggestions.tsx: its popup and its rows,
// over pi's own sources): files of the conversation's folder after `@`, and where the composer has them, commands
// after `/` at the very start and a command's arguments after `/name `. One `useSuggestionMatch` over both triggers:
// Elanor allows one list per root.
//
// The commands are known at once; the files and an extension command's arguments are asked for, and the last list
// stays (Elanor's stale list: it refuses every pick) until the answer comes. "Searching…" and "Nothing found" show for
// files only: a `/` text that names no command is a message like any other, and keeps no list open.

import { ChevronRightIcon } from "@earendil-works/elanor-icons-react/chevron-right";
import { DraftIcon } from "@earendil-works/elanor-icons-react/draft";
import { FolderIcon } from "@earendil-works/elanor-icons-react/folder";
import {
	Composer,
	type ComposerSuggestionMatch,
	type ComposerSuggestionResults,
	type ComposerSuggestionTrigger,
} from "@earendil-works/elanor-react";
import { memo, useEffect, useMemo, useState } from "react";
import type { CommandInfo, ConversationId } from "../../../protocol/session.ts";
import { errorText } from "../../notices/notices.ts";
import { useServer } from "../../transport/server.ts";
import type { PasteChip } from "./chips.tsx";
import styles from "./composer.module.css";
import { messages } from "./messages.ts";
import { slashCommand, slashCommands } from "./slash-commands.ts";
import { argumentItem, argumentQuery, commandItems, fileItem, type SuggestionItem } from "./suggestion-items.ts";

/** Where the `/` list's commands come from: the built-in ones, and this session's. */
export interface CommandSource {
	readonly session: string;
	readonly conversation: ConversationId;
	readonly commands: readonly CommandInfo[];
}

const FILES: ComposerSuggestionTrigger = { character: "@" };
// Spaces belong to the query: a command's arguments follow its name.
const COMMANDS: ComposerSuggestionTrigger = { character: "/", position: "start", spaces: true };
const FILE_TRIGGERS = [FILES];
const ALL_TRIGGERS = [FILES, COMMANDS];
const NO_ITEMS: readonly SuggestionItem[] = [];

/** What was found for a match; `error` says why a search failed. */
type Answer = ComposerSuggestionResults<SuggestionItem> & { readonly error?: string };

/**
 * Above or below the trigger's line, never beside it. An Elanor gap: its positioner keeps Base UI's popover fallback
 * (`fallbackAxisSide: 'end'`): where neither above nor below fits, it opens beside the trigger, over the line being
 * typed; Base UI's dropdown default is `'none'`.
 */
const ABOVE_OR_BELOW = { fallbackAxisSide: "none" } as const;

/**
 * The composer's lists: files under `cwd`, and `commands` where the composer runs them. Renders inside a
 * `Composer.Root`.
 */
export const MessageSuggestions = memo(function MessageSuggestions({
	cwd,
	commands,
}: {
	readonly cwd: string;
	readonly commands: CommandSource | undefined;
}) {
	const match = Composer.useSuggestionMatch(commands === undefined ? FILE_TRIGGERS : ALL_TRIGGERS);
	const answer = useAnswer(match, cwd, commands);
	const { insert, submit } = Composer.useActions<PasteChip>();
	const files = match?.character === "@";
	const done = answer?.match === match;
	// Only files say "Searching…" and "Nothing found"; nothing found for a `/` text closes the list.
	const shown = files || (answer !== undefined && answer.items.length > 0) ? match : null;
	const items = answer?.items ?? NO_ITEMS;
	const rows = items.map((item, index) => <SuggestionRow index={index} item={item} key={item.key} />);
	return (
		<Composer.Suggestions
			match={shown}
			onItemPick={(item: SuggestionItem, picked, { event }) => {
				// A space after it, so the next word, or a command's argument, follows; a folder goes on into its entries.
				const written = item.goesOn ? item.insert : `${item.insert} `;
				insert(written, { at: picked.range, reason: "item-press", event });
				// Enter on a command typed whole runs it; on one typed in part, completes it.
				if (event instanceof KeyboardEvent && event.key === "Enter" && picked.query === item.typed) submit();
			}}
			results={answer}
		>
			<Composer.SuggestionStatus />
			<Composer.SuggestionPortal>
				<Composer.SuggestionPositioner collisionAvoidance={ABOVE_OR_BELOW}>
					<Composer.SuggestionPopup className={styles.suggestions} data-suggestions="">
						<Composer.SuggestionList aria-label={messages.suggestions}>
							{items[0]?.kind === "command" ? (
								<Composer.SuggestionGroup>
									<Composer.SuggestionGroupLabel>{messages.commandsTitle}</Composer.SuggestionGroupLabel>
									{rows}
								</Composer.SuggestionGroup>
							) : (
								rows
							)}
						</Composer.SuggestionList>
						{files ? (
							<Composer.SuggestionEmpty>
								{done ? (answer.error ?? messages.nothingFound) : messages.searching}
							</Composer.SuggestionEmpty>
						) : null}
					</Composer.SuggestionPopup>
				</Composer.SuggestionPositioner>
			</Composer.SuggestionPortal>
		</Composer.Suggestions>
	);
});

/** What is found for `match`: the commands at once, the files and an extension command's arguments once answered. */
function useAnswer(
	match: ComposerSuggestionMatch | null,
	cwd: string,
	commands: CommandSource | undefined,
): Answer | undefined {
	const server = useServer();
	const known = useMemo(
		() => (match === null || commands === undefined ? undefined : knownItems(match, commands)),
		[match, commands],
	);
	const [asked, setAsked] = useState<Answer>();
	useEffect(() => {
		if (match === null || known !== undefined) return;
		let current = true;
		const argument = match.character === "/" ? argumentQuery(match.query) : undefined;
		const search =
			argument === undefined
				? server.call("fs.find", { cwd, query: match.query }).then((found) => found.map(fileItem))
				: server
						.call("session.completeCommand", {
							session: commands?.session ?? "",
							command: argument.name,
							prefix: argument.prefix,
						})
						.then((found) => found.map((completion) => argumentItem(argument.name, completion)));
		search.then(
			(items) => current && setAsked({ match, items }),
			(error) => current && setAsked({ match, items: NO_ITEMS, error: errorText(error) }),
		);
		return () => {
			current = false;
		};
	}, [match, known, server, cwd, commands?.session]);
	return useMemo(() => {
		if (match === null) return undefined;
		if (known !== undefined) return { match, items: known };
		// The last list stays until this trigger's answer comes; another trigger's list never does.
		return asked?.match.character === match.character ? asked : undefined;
	}, [match, known, asked]);
}

/** The items of a `/` match that need no asking; `undefined` where the server is asked (files, an extension's). */
function knownItems(match: ComposerSuggestionMatch, commands: CommandSource): readonly SuggestionItem[] | undefined {
	if (match.character !== "/") return undefined;
	const argument = argumentQuery(match.query);
	if (argument === undefined) return commandItems(match.query, slashCommands(), commands.commands);
	const builtIn = slashCommand(argument.name);
	if (builtIn !== undefined) {
		const found = builtIn.complete?.(argument.prefix, commands) ?? [];
		return found.map((completion) => argumentItem(argument.name, completion));
	}
	const extension = commands.commands.some((each) => each.kind === "extension" && each.name === argument.name);
	return extension ? undefined : NO_ITEMS;
}

/**
 * One row of the list: an item's icon, label and hint; a folder ends in an arrow: a pick goes into it. A stale one
 * (Elanor's, of a list answering an earlier query) is shown and never picked.
 */
function SuggestionRow({ item, index }: { readonly item: SuggestionItem; readonly index: number }) {
	return (
		<Composer.SuggestionItem className={styles.suggestion} data-suggestion={item.label} index={index}>
			{item.kind === "folder" ? <FolderIcon /> : item.kind === "file" ? <DraftIcon /> : null}
			<span className={styles.suggestionLabel}>{item.label}</span>
			{item.hint === undefined ? null : <span className={styles.suggestionHint}>{item.hint}</span>}
			{item.goesOn ? (
				<span className={styles.suggestionEnter} title={messages.goInto}>
					<ChevronRightIcon />
				</span>
			) : null}
		</Composer.SuggestionItem>
	);
}
