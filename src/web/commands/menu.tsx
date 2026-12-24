// From Pi Roam (apps/roam/plugins/commands/menu.tsx): the commands come from this page's registry, the destinations
// are pi's sessions, and a page is one component with a title (no stack of pages, no chips of a page's own).
//
// The command menu: Elanor's search dialog on a desktop, the same field and results in a bottom drawer on a phone.
// It lists the commands that have a handler where the focus was, then sessions to go to; typing ranks both. A
// command ending in "…" opens a page inside the menu: its title becomes a chip in the field, and Backspace in the
// empty field goes back.

import { Autocomplete } from "@base-ui/react/autocomplete";
import { KeyboardCommandKeyIcon } from "@earendil-works/elanor-icons-react/keyboard-command-key";
import { SearchIcon } from "@earendil-works/elanor-icons-react/search";
import { Chip, Drawer, KeyboardKey, SearchDialog } from "@earendil-works/elanor-react";
import { type KeyboardEvent, type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { hrefOf } from "../app/router.ts";
import { keepFocus } from "../kit/keep-focus.ts";
import { TimeAgo } from "../kit/time-ago.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { folderNames } from "../rail/rail-model.ts";
import { useSessionIndex } from "../stores/session-index.ts";
import {
	type Command,
	type CommandHandler,
	declaredCommands,
	defineCommand,
	handledIn,
	useCommand,
} from "./commands.ts";
import { FirstKeyCaps } from "./key-caps.tsx";
import { runCommand } from "./key-dispatch.ts";
import { isImeKey } from "./key-events.ts";
import styles from "./menu.module.css";
import { continueRow, MenuGroup, MenuMessage, MenuResult } from "./menu-parts.tsx";
import { closeMenu, closeMenuFor, leaveMenuPage, type MenuState, openMenu, useMenuState } from "./menu-store.ts";
import { messages } from "./messages.ts";
import { switchSessionPage } from "./pages/switch-session.tsx";
import { rankLabel } from "./rank.ts";
import { ScopeContext, useScope } from "./scope.ts";

/** Open command menu: the menu of every command and session. */
export const OpenMenu = defineCommand({ id: "open-command-menu", title: messages.openMenu, keys: ["mod+k"] });

/** The command menu, mounted once at the page's root: it opens by its command, or by `openMenu`. */
export function CommandMenu() {
	const state = useMenuState();
	useCommand(OpenMenu, () => (state.open ? closeMenu() : openMenu()));
	// Each opening, and each page, starts with its own field.
	return state.open ? <Opened key={state.page?.title ?? ""} state={state} /> : null;
}

/** The open menu on one page. */
function Opened({ state }: { state: MenuState }) {
	const narrow = useNarrowViewport();
	const [query, setQuery] = useState(state.query);
	const { scope, ref } = useScope({ modal: true });
	const field = useRef<HTMLInputElement>(null);
	const { page } = state;
	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (isImeKey(event.nativeEvent)) return;
		const input = event.currentTarget;
		// Plain Backspace: with a modifier it is a key of the page's own (pi's Ctrl+Backspace deletes a session).
		const plain = !(event.ctrlKey || event.metaKey || event.altKey);
		if (event.key === "Backspace" && plain && input.value === "" && page !== undefined) {
			event.preventDefault();
			leaveMenuPage();
		} else if (event.key === "Tab" && !event.shiftKey) {
			const active = input.getAttribute("aria-activedescendant");
			if (continueRow(active === null ? null : document.getElementById(active))) event.preventDefault();
		}
	};
	// Written as a person types (an input event): Base UI highlights the first result again only for typing.
	const write = (next: string) => {
		const typed = field.current;
		if (typed === null) return setQuery(next);
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(typed, next);
		typed.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: next }));
		typed.focus();
	};
	// Nor does it highlight rows that turn up later, as a page's do once the server answers: where rows changed and none
	// is highlighted, an arrow goes to the first.
	const followRows = useCallback((list: HTMLElement | null) => {
		if (list === null) return;
		const changed = new MutationObserver(() => {
			if (!list.querySelector("[data-menu-row]") || list.querySelector("[data-highlighted]")) return;
			const arrow = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "ArrowDown" });
			field.current?.dispatchEvent(arrow);
		});
		changed.observe(list, { childList: true, subtree: true });
		return () => changed.disconnect();
	}, []);
	const onOpenChange = (open: boolean) => {
		if (!open) closeMenu();
	};
	const content = (
		<ScopeContext value={scope}>
			<SearchDialog.Form className={styles.form} onSubmit={(event) => event.preventDefault()}>
				<span className={styles.chips}>
					{page === undefined ? null : (
						<Chip.Root
							className={styles.chip}
							data-menu-chip=""
							// Out of the tab order: the dialog focuses its first tabbable element, which is the field's (the
							// keyboard takes the chip away with Backspace).
							render={<button aria-label={messages.back} onClick={leaveMenuPage} tabIndex={-1} type="button" />}
						>
							<Chip.Label>{page.title}</Chip.Label>
							<Chip.Separator />
						</Chip.Root>
					)}
				</span>
				<SearchDialog.Input
					aria-label={page?.placeholder ?? messages.placeholder}
					onKeyDown={onKeyDown}
					placeholder={page?.placeholder ?? messages.placeholder}
					ref={field}
				/>
				<SearchDialog.Close aria-label={messages.close} />
			</SearchDialog.Form>
			{page?.tools === undefined ? null : (
				// A press on a control keeps the focus in the field: typing and the arrows go on.
				// biome-ignore lint/a11y/noStaticElementInteractions: the controls inside are the controls.
				<div className={styles.tools} data-menu-tools="" onMouseDown={keepFocus}>
					<page.tools />
				</div>
			)}
			<SearchDialog.Results>
				<SearchDialog.List aria-label={messages.results} ref={followRows}>
					{page === undefined ? (
						<RootPage query={query.trim()} state={state} />
					) : (
						<page.component close={closeMenu} query={query} setQuery={write} />
					)}
				</SearchDialog.List>
			</SearchDialog.Results>
			{/* Keys are a keyboard's: a phone's drawer says none. */}
			{page?.hints === undefined || narrow ? null : (
				<SearchDialog.Footer className={styles.hints}>
					{page.hints.map(({ key, does, row, link }) => (
						<SearchDialog.Hint
							data-menu-link-hint={link ? "" : undefined}
							data-menu-row-hint={row ? "" : undefined}
							key={key}
						>
							<KeyboardKey>{key}</KeyboardKey> {does}
						</SearchDialog.Hint>
					))}
				</SearchDialog.Footer>
			)}
		</ScopeContext>
	);
	const popup = { "aria-label": messages.menu, "data-command-menu": "", ref };
	if (narrow) {
		// SearchDialog.Popup owns both a dialog and an inline autocomplete. Supply just the latter inside the drawer
		// so there is only one focus trap, backdrop and dismissal.
		return (
			<Drawer.Root onOpenChange={onOpenChange} open>
				<Drawer.VirtualKeyboardProvider>
					<Drawer.Portal>
						<Drawer.Backdrop />
						<Drawer.Viewport className={styles.viewport}>
							<Drawer.Popup {...popup} className={styles.drawer} initialFocus={field}>
								<span aria-hidden className={styles.handle} />
								<Autocomplete.Root
									autoHighlight="always"
									inline
									keepHighlight
									mode="none"
									onValueChange={setQuery}
									open
									value={query}
								>
									{content}
								</Autocomplete.Root>
							</Drawer.Popup>
						</Drawer.Viewport>
					</Drawer.Portal>
				</Drawer.VirtualKeyboardProvider>
			</Drawer.Root>
		);
	}
	return (
		<SearchDialog.Root onOpenChange={onOpenChange} open>
			<SearchDialog.Popup {...popup} className={styles.popup} onValueChange={setQuery} value={query}>
				{content}
			</SearchDialog.Popup>
		</SearchDialog.Root>
	);
}

/** The least rank of a label that holds the query whole (rank.ts). */
const SUBSTRING = 50;

/** How many sessions the root page lists: the most recent while nothing is typed, the best matches once it is. */
const SESSIONS_SHOWN = 8;

/** The menu's first page: the commands handled where the focus was, then sessions. Typing ranks both in one list. */
function RootPage({ query, state }: { query: string; state: MenuState }) {
	const index = useSessionIndex();
	// The commands of what the focus was in come first, then the page's own; each by title.
	const commands = useMemo(
		() =>
			declaredCommands()
				.flatMap((command) => {
					const handled = command.id === OpenMenu.id ? undefined : handledIn(command, state.chain);
					return handled === undefined ? [] : [{ command, handler: handled.run, depth: handled.depth }];
				})
				.sort((a, b) => a.depth - b.depth || a.command.title.localeCompare(b.command.title)),
		[state.chain],
	);
	const sessions = useMemo(() => {
		if (index.kind !== "ready") return [];
		const names = folderNames([...new Set(index.sessions.map((session) => session.cwd))]);
		return index.sessions.map((session) => ({
			session,
			title: (session.name ?? session.firstMessage ?? "").replace(/\s+/g, " ").trim(),
			project: names.get(session.cwd) ?? session.cwd,
		}));
	}, [index]);
	// Closed first: a handler that opens a page turns the menu to it in the same step.
	const pick = (command: Command, handler: CommandHandler) => () => closeMenuFor(() => runCommand(command, handler));
	const commandRow = ({ command, handler }: (typeof commands)[number]) => (
		<MenuResult
			icon={command.icon ?? KeyboardCommandKeyIcon}
			key={command.id}
			onPick={pick(command, handler)}
			title={command.title}
			value={command.id}
			wholeTitle
		>
			<FirstKeyCaps command={command} />
		</MenuResult>
	);
	const sessionRow = ({ session, title, project }: (typeof sessions)[number]) => (
		<MenuResult
			hint={project}
			href={hrefOf({ screen: "session", session: session.id })}
			key={session.id}
			title={title === "" ? messages.untitled : title}
			value={session.id}
		>
			<TimeAgo at={session.modifiedAt} />
		</MenuResult>
	);
	if (query === "") {
		const recent = sessions.toSorted((a, b) => b.session.modifiedAt - a.session.modifiedAt).slice(0, SESSIONS_SHOWN);
		return (
			<>
				{commands.length === 0 ? null : <MenuGroup title={messages.commands}>{commands.map(commandRow)}</MenuGroup>}
				{recent.length === 0 ? null : <MenuGroup title={messages.sessions}>{recent.map(sessionRow)}</MenuGroup>}
			</>
		);
	}
	// One list, best match first; a command wins a tie with a session.
	const rows: { score: number; row: ReactNode }[] = [];
	for (const each of commands) {
		const score = Math.max(
			rankLabel(query, each.command.title),
			...(each.command.searchTerms ?? []).map((term) => rankLabel(query, term)),
		);
		if (score > 0) rows.push({ score: score + 0.5, row: commandRow(each) });
	}
	// A session's name is a sentence: only a real match of it counts, not its letters found in order.
	const matched = sessions
		.map((each) => ({ each, score: rankLabel(query, each.title) }))
		.filter(({ score }) => score >= SUBSTRING)
		.sort((a, b) => b.score - a.score || b.each.session.modifiedAt - a.each.session.modifiedAt)
		.slice(0, SESSIONS_SHOWN);
	for (const { each, score } of matched) rows.push({ score, row: sessionRow(each) });
	rows.sort((a, b) => b.score - a.score);
	return (
		<>
			{rows.map(({ row }) => row)}
			{rows.length === 0 ? <MenuMessage>{messages.nothingFound}</MenuMessage> : null}
			<MenuResult
				icon={SearchIcon}
				onPick={() => openMenu(switchSessionPage, query)}
				title={messages.searchMessagesFor(query)}
				value="search-messages"
			/>
		</>
	);
}
