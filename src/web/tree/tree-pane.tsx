// The Tree pane: a session's whole tree as pi's `/tree` shows it, drawn as a list one can move in. Each entry under
// its parent, branch points by indentation and joins, the path to the leaf marked and the leaf saying "You're here".
// A press or Enter on an entry goes there as pi does (`use-leaving.ts`); pi's filters, typing to search, folding,
// labels edited in place and Copy are here too, each also a command with pi's key. A long session has thousands of
// entries: the rows are plain elements the browser skips while they are out of sight.

import { AccountTreeIcon } from "@earendil-works/elanor-icons-react/account-tree";
import {
	type KeyboardEvent,
	type MouseEvent,
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { SessionEntry } from "../../protocol/session.ts";
import { useCommand } from "../commands/commands.ts";
import { isImeKey } from "../commands/key-events.ts";
import { isKeyOf } from "../conversation/index.ts";
import { errorText } from "../notices/notices.ts";
import { definePane, type PaneProps } from "../panes/panes.ts";
import { useConversation } from "../stores/open-sessions.ts";
import { forkBefore } from "./acts.ts";
import {
	CopyEntry,
	EditLabel,
	FoldOrUp,
	NextFilter,
	PreviousFilter,
	SetFilter,
	ToggleLabelTimes,
	UnfoldOrDown,
} from "./commands.ts";
import { onTreeFocus } from "./focus.ts";
import { holdOf } from "./hold.ts";
import { LeaveAside } from "./leave-aside.tsx";
import { messages } from "./messages.ts";
import { isHere, standingAt } from "./model/moves.ts";
import { treeOf } from "./model/nodes.ts";
import {
	cycleFilter,
	nearestRow,
	segmentStart,
	TREE_FILTERS,
	type TreeFilter,
	toggleFilter,
	treeRows,
} from "./model/rows.ts";
import { copyText } from "./model/words.ts";
import { RowMenu, type RowMenuAt } from "./row-menu.tsx";
import { type TreeSettings, useTreeSettings } from "./settings.ts";
import styles from "./tree.module.css";
import { type RowActs, rowElementId, TreeRowView } from "./tree-row.tsx";
import { TreeToolbar } from "./tree-toolbar.tsx";
import { useLeaving } from "./use-leaving.ts";

const NONE_FOLDED: ReadonlySet<string> = new Set();

/** How many rows Page Up and Page Down move by. */
const PAGE = 12;

/** The tree of `session`, once the page holds its conversation and pi's settings of the tree are read. */
function TreePane({ session }: PaneProps) {
	const state = useConversation(session, "main");
	const settings = useTreeSettings(state?.cwd ?? "");
	// A short wait draws nothing.
	if (state === undefined || settings === undefined) return null;
	return <Tree cwd={state.cwd} entries={state.entries} leafId={state.leafId} session={session} settings={settings} />;
}

/** What the person set on the tree, besides its filter. */
interface Shown {
	readonly query: string;
	readonly folded: ReadonlySet<string>;
}

/** The tree itself. Memoized: a streaming answer changes neither the entries nor the leaf. */
const Tree = memo(function Tree(props: {
	readonly session: string;
	readonly cwd: string;
	readonly entries: readonly SessionEntry[];
	readonly leafId: string | null;
	readonly settings: TreeSettings;
}) {
	const { session, cwd, entries, leafId, settings } = props;
	// The filter is pi's setting until the person picks one here.
	const [picked, setPicked] = useState<TreeFilter>();
	const filter = picked ?? settings.filter;
	const [shown, setShown] = useState<Shown>({ query: "", folded: NONE_FOLDED });
	const [labelTimes, setLabelTimes] = useState(false);
	// The keyboard's row, by its entry: the leaf's until the person moves, and again once the conversation stands
	// elsewhere. A label just set becomes the leaf, but the conversation stands where it did.
	const [moved, setMoved] = useState<{ id: string; standing: string | null }>();
	const [labeling, setLabeling] = useState<string>();
	const [menu, setMenu] = useState<RowMenuAt>();
	// Whether a text field of the tree has the focus: the search, a row's label or the instructions for a summary.
	const [typing, setTyping] = useState(false);
	const steps = useLeaving(session, "offer");
	const { clearNote } = steps;
	const list = useRef<HTMLDivElement>(null);
	const search = useRef<HTMLInputElement>(null);
	// Whether the focus was in the tree as the filter changed: it may be on a row's control, which can go with its row.
	const held = useRef(false);

	const tree = useMemo(() => treeOf(entries), [entries]);
	const rows = useMemo(
		() => treeRows(tree, leafId, { filter, query: shown.query, folded: shown.folded }),
		[tree, leafId, filter, shown],
	);
	const standing = useMemo(() => standingAt(tree, leafId), [tree, leafId]);
	const went = moved?.standing === standing;
	const at = nearestRow(rows, tree, went ? moved.id : leafId);
	const cursor = rows.rows[at]?.id;

	// The latest of what the acts below read, so they stay the same functions and unchanged rows never render.
	const latest = useRef({ rows, at, standing, tree, filter, steps });
	useLayoutEffect(() => {
		latest.current = { rows, at, standing, tree, filter, steps };
	});

	// Whatever the person goes on to in the tree takes the last quiet line away.
	const goTo = useCallback(
		(index: number) => {
			clearNote();
			const { rows, standing } = latest.current;
			const row = rows.rows[index];
			if (row !== undefined) setMoved({ id: row.id, standing });
		},
		[clearNote],
	);
	// As pi: another filter or search unfolds everything.
	const setFilter = useCallback(
		(next: TreeFilter) => {
			held.current = list.current?.contains(document.activeElement) ?? false;
			clearNote();
			setPicked(next);
			setShown((now) => ({ ...now, folded: NONE_FOLDED }));
		},
		[clearNote],
	);
	const setQuery = useCallback(
		(query: string) => {
			clearNote();
			setShown({ query, folded: NONE_FOLDED });
		},
		[clearNote],
	);
	const fold = useCallback(
		(id: string, folded: boolean) => {
			clearNote();
			setShown((now) => {
				const next = new Set(now.folded);
				if (folded) next.add(id);
				else next.delete(id);
				return { ...now, folded: next };
			});
		},
		[clearNote],
	);
	const openMenu = useCallback(
		(at: RowMenuAt) => {
			clearNote();
			setMoved({ id: at.id, standing: latest.current.standing });
			setMenu(at);
		},
		[clearNote],
	);
	const editLabel = useCallback(
		(id: string) => {
			clearNote();
			setLabeling(id);
		},
		[clearNote],
	);
	const entryOf = useCallback((id: string) => latest.current.tree.byId.get(id)?.entry, []);
	const focusList = useCallback(() => list.current?.focus({ preventScroll: true }), []);

	const acts = useMemo<RowActs>(
		() => ({
			select: (id) => {
				const entry = entryOf(id);
				if (entry === undefined) return;
				setMoved({ id, standing: latest.current.standing });
				focusList();
				latest.current.steps.select(entry);
			},
			toggleFold: (id) => {
				const row = latest.current.rows.rows[latest.current.rows.indexOf.get(id) ?? -1];
				if (row !== undefined) fold(id, !row.folded);
			},
			openMenu: (id, anchor) => openMenu({ id, anchor }),
			saveLabel: (id, label, byKey) => {
				// The labeled row is the keyboard's, wherever the leaf went while the label was typed. A press elsewhere that
				// saves it leaves the keyboard's row as it is: scrolling to another would move what is pressed from under it.
				const { rows, at, standing } = latest.current;
				setMoved({ id: byKey ? id : (rows.rows[at]?.id ?? id), standing });
				const hold = holdOf(session);
				hold?.server
					.call("session.setLabel", { session, entryId: id, label })
					.catch((error: unknown) => latest.current.steps.say(id, messages.couldntLabel(errorText(error)), true));
			},
			endLabel: (byKey) => {
				setLabeling(undefined);
				if (byKey) focusList();
			},
		}),
		[session, fold, openMenu, focusList, entryOf],
	);

	const copy = useCallback(
		(id: string) => {
			const entry = entryOf(id);
			const text = entry === undefined ? undefined : copyText(entry);
			const { say } = latest.current.steps;
			if (text === undefined) return say(id, messages.nothingToCopy);
			navigator.clipboard.writeText(text).then(
				() => say(id, messages.copied),
				(error: unknown) => say(id, messages.couldntCopy(errorText(error)), true),
			);
		},
		[entryOf],
	);
	const forkFrom = useCallback(
		(id: string) => {
			const hold = holdOf(session);
			const { say } = latest.current.steps;
			if (hold === undefined) return;
			forkBefore(hold, id).then(
				(forked) => (forked ? undefined : say(id, messages.forkRefused)),
				(error: unknown) => say(id, errorText(error), true),
			);
		},
		[session],
	);

	const foldOrUp = () => {
		const row = rows.rows[at];
		if (row === undefined) return;
		if (row.foldable && !row.folded) fold(row.id, true);
		else goTo(segmentStart(rows, at, "up"));
	};
	const unfoldOrDown = () => {
		const row = rows.rows[at];
		if (row === undefined) return;
		if (row.folded) fold(row.id, false);
		else goTo(segmentStart(rows, at, "down"));
	};

	// The tree's commands, with pi's keys; a filter's key in a field would take the text's own key, so none runs there.
	const here = cursor === undefined || typing ? undefined : cursor;
	for (const each of TREE_FILTERS) {
		// biome-ignore lint/correctness/useHookAtTopLevel: pi's five filters, the same at every render.
		useCommand(SetFilter[each], typing ? undefined : () => setFilter(toggleFilter(filter, each)));
	}
	useCommand(NextFilter, typing ? undefined : () => setFilter(cycleFilter(filter, 1)));
	useCommand(PreviousFilter, typing ? undefined : () => setFilter(cycleFilter(filter, -1)));
	useCommand(FoldOrUp, here === undefined ? undefined : foldOrUp);
	useCommand(UnfoldOrDown, here === undefined ? undefined : unfoldOrDown);
	useCommand(EditLabel, here === undefined ? undefined : () => editLabel(here));
	useCommand(ToggleLabelTimes, typing ? undefined : () => setLabelTimes((on) => !on));
	useCommand(CopyEntry, here === undefined ? undefined : () => copy(here));

	// `/tree` and a double Escape ask for the focus: the arrows move at once.
	useEffect(() => onTreeFocus(session, focusList), [session, focusList]);
	// The keyboard's row stays in sight: on opening the leaf comes to the middle; a row the person went to comes into
	// view; a leaf that moved by itself (the agent wrote on) only while the row before it was in view, so a reader
	// who scrolled elsewhere stays there, and never while a row's menu is open: the menu would go with its row.
	const before = useRef<{ cursor: string | undefined; shown: Shown; filter: TreeFilter }>({
		cursor: undefined,
		shown,
		filter,
	});
	const menuOpen = menu !== undefined;
	useLayoutEffect(() => {
		const last = before.current;
		// Another filter, search or fold lays the rows out anew: the keyboard's row is where to look.
		const laidOut = last.shown !== shown || last.filter !== filter;
		before.current = { cursor, shown, filter };
		if (last.filter !== filter && held.current && document.activeElement === document.body) focusList();
		if (cursor === undefined || (cursor === last.cursor && !laidOut)) return;
		const row = document.getElementById(rowElementId(cursor));
		if (last.cursor === undefined) row?.scrollIntoView({ block: "center" });
		else if (went || laidOut || (!menuOpen && inView(document.getElementById(rowElementId(last.cursor))))) {
			row?.scrollIntoView({ block: "nearest" });
		}
	}, [cursor, went, shown, filter, menuOpen, focusList]);

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (isImeKey(event.nativeEvent) || event.defaultPrevented) return;
		// A field inside a row (a label being edited) and what a row asks take their own keys, a row's button its press.
		const target = event.target as Element;
		if (target.closest("input, textarea, [data-tree-aside]") !== null) return;
		if (target !== event.currentTarget && (event.key === "Enter" || event.key === " ")) return;
		const count = rows.rows.length;
		const step = (to: number) => {
			event.preventDefault();
			goTo(to);
		};
		switch (event.key) {
			case "ArrowUp":
				return step(at <= 0 ? count - 1 : at - 1);
			case "ArrowDown":
				return step(at >= count - 1 ? 0 : at + 1);
			case "PageUp":
				return step(Math.max(0, at - PAGE));
			case "PageDown":
				return step(Math.min(count - 1, at + PAGE));
			case "Home":
				return step(0);
			case "End":
				return step(count - 1);
			case "ArrowLeft":
				event.preventDefault();
				return foldOrUp();
			case "ArrowRight":
				event.preventDefault();
				return unfoldOrDown();
			case "Enter":
				event.preventDefault();
				if (cursor !== undefined) acts.select(cursor);
				return;
			case "Escape":
				if (shown.query === "") return clearNote();
				event.preventDefault();
				return setQuery("");
			case "ContextMenu":
			case "F10": {
				if (event.key === "F10" && !event.shiftKey) return;
				const row = cursor === undefined ? null : document.getElementById(rowElementId(cursor));
				if (cursor === undefined || row === null) return;
				event.preventDefault();
				return openMenu({ id: cursor, anchor: row });
			}
		}
		// Typing searches, as in pi's tree: the letter goes to the search field. A key of a command stays the command's.
		const letter = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
		if (letter && event.key !== " " && !isKeyOf(EditLabel, event) && !isKeyOf(ToggleLabelTimes, event)) {
			search.current?.focus();
		}
	};
	const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
		if (isImeKey(event.nativeEvent)) return;
		const count = rows.rows.length;
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			goTo(event.key === "ArrowDown" ? (at >= count - 1 ? 0 : at + 1) : at <= 0 ? count - 1 : at - 1);
		} else if (event.key === "Enter") {
			event.preventDefault();
			if (cursor !== undefined) acts.select(cursor);
		} else if (event.key === "Escape") {
			event.preventDefault();
			if (shown.query !== "") return setQuery("");
			clearNote();
			focusList();
		}
	};
	const onContextMenu = (event: MouseEvent<HTMLDivElement>) => {
		// A press on a row's own control, or in what it asks, keeps the browser's menu.
		const target = event.target as Element;
		const row = target.closest("[data-tree-row]");
		if (row === null || target.closest("input, textarea") !== null) return;
		event.preventDefault();
		const { clientX: x, clientY: y } = event;
		const id = row.getAttribute("data-tree-row") as string;
		openMenu({ id, anchor: { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) } });
	};

	const asidesOf = (id: string) => {
		const asides = steps.asides.filter((aside) => aside.entryId === id);
		if (asides.length === 0) return undefined;
		return asides.map((aside) => <LeaveAside aside={aside} key={aside.kind} onClose={focusList} steps={steps} />);
	};
	const menuNode = menu === undefined ? undefined : tree.byId.get(menu.id);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: only told which control inside has the focus.
		<div
			className={styles.tree}
			data-tree=""
			onBlur={() => setTyping(false)}
			onFocus={(event) => setTyping(event.target.matches("input, textarea"))}
		>
			<TreeToolbar
				filter={filter}
				labelTimes={labelTimes}
				onFilter={setFilter}
				onLabelTimes={setLabelTimes}
				onQuery={setQuery}
				onSearchKey={onSearchKey}
				query={shown.query}
				search={search}
			/>
			{/* There with no rows too: it holds the keyboard's focus, which a filter that shows nothing would else drop. */}
			<div
				aria-activedescendant={cursor === undefined ? undefined : rowElementId(cursor)}
				aria-label={messages.sessionTree}
				className={styles.rows}
				data-tree-rows=""
				onContextMenu={onContextMenu}
				onKeyDown={onKeyDown}
				ref={list}
				role="tree"
				tabIndex={0}
			>
				{rows.rows.length === 0 ? (
					<p className={styles.empty} data-tree-empty="">
						{emptyWords(entries.length, shown.query, filter)}
					</p>
				) : null}
				{rows.rows.map((row) => (
					<TreeRowView
						acts={acts}
						aside={asidesOf(row.id)}
						cursor={row.id === cursor}
						cwd={cwd}
						key={row.id}
						labeling={row.id === labeling}
						labelTimes={labelTimes}
						row={row}
						session={session}
					/>
				))}
			</div>
			<RowMenu
				at={menu}
				entry={menuNode}
				here={menuNode !== undefined && isHere(tree, menuNode.entry, leafId)}
				onClose={() => setMenu(undefined)}
				onCopy={copy}
				onFork={forkFrom}
				onLabel={editLabel}
				onRemoveLabel={(id) => acts.saveLabel(id, undefined, true)}
				onSelect={acts.select}
			/>
		</div>
	);
});

/** What the pane says in the rows' place. */
function emptyWords(entries: number, query: string, filter: TreeFilter): string {
	if (entries === 0) return messages.noEntries;
	if (query.trim() !== "") return messages.nothingFound;
	return filter === "labeled-only" ? messages.noLabels : messages.nothingShown;
}

/** Whether `row` is in sight inside what scrolls it; a row that isn't drawn is not. */
function inView(row: Element | null): boolean {
	if (row === null) return false;
	let scroller = row.parentElement;
	while (scroller !== null && !/auto|scroll/.test(getComputedStyle(scroller).overflowY))
		scroller = scroller.parentElement;
	const frame = (scroller ?? document.documentElement).getBoundingClientRect();
	const box = row.getBoundingClientRect();
	return box.bottom > frame.top && box.top < frame.bottom;
}

definePane({ kind: "tree", title: messages.tree, icon: AccountTreeIcon, component: TreePane });
