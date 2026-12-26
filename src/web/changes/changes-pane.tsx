// From Pi Roam (plugins/vcs/changes-pane.tsx): the repository is the one the session works in, read by the server's
// git, and the comments are the person's drafts, which Send hands to the agent as one message.
//
// The Changes pane: the repository a session works in, as a pull request shows it. Its head says the branch and its
// base, with Refresh, the layout and Send (the person's drafts to the agent); while there are both uncommitted
// changes and commits, a switch under it picks what to show: Uncommitted (the default: what the agent is working on)
// or Branch (everything since the base). Under it two parts, each scrolling on its own: the navigator (for Branch all
// changes and the newest commits, the rest on a click: a click shows one alone, Shift-click a span; then the range's
// files as a tree, `file-tree.tsx`) and the diffs (every file's with its comments, or one picked file's in a long
// range or a new folder). A wide pane puts them side by side; a narrow one folds the navigator into a bar over the
// diffs. The pane reads the repository as it opens, on Refresh and at each end of the agent's turn: nothing watches
// the files, so a change made in a terminal shows at the next turn's end or Refresh.

import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { ChevronLeftIcon } from "@earendil-works/elanor-icons-react/chevron-left";
import { ChevronRightIcon } from "@earendil-works/elanor-icons-react/chevron-right";
import { DifferenceIcon } from "@earendil-works/elanor-icons-react/difference";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { RefreshIcon } from "@earendil-works/elanor-icons-react/refresh";
import { ViewAgendaIcon } from "@earendil-works/elanor-icons-react/view-agenda";
import { ViewColumn2Icon } from "@earendil-works/elanor-icons-react/view-column-2";
import { Button, IconButton, SegmentedControl, Text, Tooltip } from "@earendil-works/elanor-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangedFile, ChangedFiles, Revision, RevisionRange, Stack } from "../../protocol/changes.ts";
import { defineSessionBuiltin } from "../builtin/builtin.ts";
import { defineCommand } from "../commands/commands.ts";
import { useWarmCodeColors } from "../kit/code/code-colors.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { TimeAgo } from "../kit/time-ago.ts";
import { errorText } from "../notices/notices.ts";
import { definePane, type PaneProps } from "../panes/panes.ts";
import { useConversation } from "../stores/open-sessions.ts";
import { type Server, useServer } from "../transport/server.ts";
import styles from "./changes.module.css";
import { CommentCard, StaleReview } from "./comments.tsx";
import type { Layout } from "./diff-lines.tsx";
import { type Draft, dropDrafts, useDrafts } from "./drafts.ts";
import { FileSection, type SectionPlace, sameRange, sectionId } from "./file-section.tsx";
import { FileTree, type TreeShared } from "./file-tree.tsx";
import { type Loaded, LoadSlots, useLoad } from "./load.ts";
import { messages } from "./messages.ts";
import { treeOf } from "./tree-model.ts";

/** The pane of `session`: the changes of the repository its conversation works in. */
function ChangesPane({ session, shown }: PaneProps) {
	const state = useConversation(session, "main");
	// A short wait draws nothing; assistive technology is told what is coming.
	if (state === undefined) return <output aria-busy="true" aria-label={messages.loading} />;
	return <Changes cwd={state.cwd} running={state.session.activity.running} session={session} shown={shown} />;
}

/** What the changes are drawn from. */
type ChangesProps = {
	readonly session: string;
	/** The folder whose repository is shown. */
	readonly cwd: string;
	/** A run of the agent's goes on: at its end the repository is read again. */
	readonly running: boolean;
	/** In sight: one behind another tab reads the repository again only once it shows. */
	readonly shown: boolean;
};

/** The changes of the repository holding folder `cwd`, filling their place, with `session`'s drafts. */
export function Changes(props: ChangesProps) {
	// Keyed by the session and its folder: nothing it shows leaks into another.
	return (
		<div className={styles.changes}>
			<RepositoryReview key={`${props.session}\n${props.cwd}`} {...props} />
		</div>
	);
}

/** How many runs ended since the caller mounted: `running` going from true to false. */
function useTurnEnds(running: boolean): number {
	const [ends, setEnds] = useState(0);
	const was = useRef(running);
	useEffect(() => {
		if (was.current && !running) setEnds((count) => count + 1);
		was.current = running;
	}, [running]);
	return ends;
}

/** The review of the repository holding folder `cwd` (see the file's head). */
function RepositoryReview({ session, cwd, running, shown }: ChangesProps) {
	// Shiki and the common grammars load while the stack does: the first diff colors on its first paint.
	useWarmCodeColors();
	const server = useServer();
	const turns = useTurnEnds(running);
	const [refreshes, setRefreshes] = useState(0);
	const generation = turns + refreshes;
	const stack = useLoad(generation, () => server.call("git.stack", { cwd }), shown);
	const drafts = useDrafts(session);
	const refresh = () => setRefreshes((count) => count + 1);
	switch (stack.kind) {
		case "loading":
			return <Text className={styles.note}>{messages.loading}</Text>;
		case "failed":
			return (
				<div className={styles.pane}>
					<ErrorLine text={stack.error} />
					<Button className={styles.retry} hierarchy="secondary" onClick={refresh}>
						{messages.refresh}
					</Button>
				</div>
			);
		case "ready":
			break;
	}
	if (stack.value.kind === "none") return <Text className={styles.note}>{messages.noRepository(cwd)}</Text>;
	return (
		<StackView
			drafts={drafts}
			generation={generation}
			key={stack.value.stack.root}
			onRefresh={refresh}
			refreshing={stack.stale}
			session={session}
			stack={stack.value.stack}
		/>
	);
}

/** A range as the reader picked it: all changes, or revisions by id (`anchor` where Shift extends from). */
type Picked =
	| { readonly kind: "all" }
	| { readonly kind: "revisions"; readonly anchor: string; readonly other: string };

const ALL: Picked = { kind: "all" };

/** What the pane shows: the uncommitted changes alone, or the branch (all changes since the base, or picked commits). */
type Scope = "uncommitted" | "branch";

const SCOPES: readonly Scope[] = ["uncommitted", "branch"];

/**
 * What the diffs side shows: every listed file's diff, scrolled to `jump` (a file picked in the list: `count` tells
 * one pick of it from the next), or one file's alone (a pick in a long list, or inside a new folder); each for the
 * files read at `place`. A refresh keeps the path, not the old file metadata.
 */
type Shown =
	| {
			readonly kind: "all";
			readonly place: SectionPlace;
			readonly jump: { readonly path: string; readonly count: number };
	  }
	| { readonly kind: "one"; readonly place: SectionPlace; readonly file: ChangedFile };

/** More files than this in a range: no list of every diff, a pick in the file list shows one. */
const MANY_FILES = 100;

/** More changed lines than this in a file: its diff in the list of every diff waits for a click. */
const MANY_LINES = 2000;

/**
 * A repository's review: its head over two parts, the navigator (the revisions and the file tree) and the diffs, each
 * scrolling on its own; side by side in a wide pane, else the navigator folds into a bar over the diffs.
 */
function StackView({
	refreshing,
	stack,
	session,
	drafts,
	generation,
	onRefresh,
}: {
	readonly stack: Stack;
	readonly refreshing: boolean;
	readonly session: string;
	/** The session's drafts, in whichever repository. */
	readonly drafts: readonly Draft[];
	readonly generation: number;
	readonly onRefresh: () => void;
}) {
	const server = useServer();
	const [picked, setPicked] = useState<Picked>(ALL);
	// The reader's pick of a scope; none: uncommitted while there is something uncommitted.
	const [chosen, setChosen] = useState<Scope>();
	const [layout, setLayout] = useState<Layout>("unified");
	const [viewed, setViewed] = useState<ReadonlySet<string>>(EMPTY);
	const [opened, setOpened] = useState<ReadonlyMap<string, boolean>>(NO_CHOICES);
	const [folders, setFolders] = useState<ReadonlyMap<string, boolean>>(NO_CHOICES);
	const [shown, setShown] = useState<Shown>();
	// The navigator on a narrow pane: open or closed by the reader, else open while the diffs side lists no diffs.
	const [navigating, setNavigating] = useState<boolean>();
	const [slots] = useState(() => new LoadSlots(PATCHES_AT_ONCE));
	const working = stack.revisions[0]?.kind === "working" ? stack.revisions[0] : undefined;
	const both = working !== undefined && stack.revisions.length > 1;
	const uncommitted = working !== undefined && (chosen !== "branch" || !both);
	const scope: Scope = uncommitted ? "uncommitted" : "branch";
	const { from, to } =
		(uncommitted ? { from: working.revision, to: working.revision } : rangeOf(stack.revisions, picked)) ?? {};
	const range = useMemo(() => (from === undefined || to === undefined ? undefined : { from, to }), [from, to]);
	// The drafts of this repository, and by file.
	const here = useMemo(() => drafts.filter((draft) => draft.root === stack.root), [drafts, stack.root]);
	const byFile = useMemo(() => {
		const found = new Map<string, Draft[]>();
		for (const draft of here) found.set(draft.path, [...(found.get(draft.path) ?? []), draft]);
		return found;
	}, [here]);
	const place = useMemo(
		(): SectionPlace | undefined =>
			range === undefined ? undefined : { root: stack.root, range, generation, slots },
		[stack.root, range, generation, slots],
	);
	// Keep the list and the place it came from together: the old list is for display only.
	const files = useLoad(place, (source) => readFiles(server, source, shown), !refreshing);
	const listing = files.kind === "ready" ? files.value : undefined;
	const changed = listing?.changed;
	const stale = refreshing || (files.kind === "ready" && files.stale);
	const many = changed !== undefined && changed.files.length > MANY_FILES;
	if (shown !== undefined && !stale && shown.place !== place) {
		setShown(listing?.retained);
		if (!listing?.retained) setNavigating(undefined);
	}
	const onViewed = useCallback(
		(path: string, on: boolean) =>
			setViewed((now) => {
				const next = new Set(now);
				if (on) next.add(path);
				else next.delete(path);
				return next;
			}),
		[],
	);
	const onOpen = useCallback((path: string, open: boolean) => setOpened((now) => new Map(now).set(path, open)), []);
	const onFolder = useCallback((path: string, open: boolean) => setFolders((now) => new Map(now).set(path, open)), []);
	const onPick = useCallback(
		(file: ChangedFile, listed: boolean) => {
			if (place === undefined || stale) return;
			setNavigating(false);
			setOpened((now) => new Map(now).set(file.path, true));
			setShown((now) =>
				listed && !many
					? {
							kind: "all",
							place,
							jump: { path: file.path, count: (now?.kind === "all" ? now.jump.count : 0) + 1 },
						}
					: { kind: "one", place, file },
			);
		},
		[place, stale, many],
	);
	const onScope = (next: Scope) => {
		setChosen(next);
		setNavigating(undefined);
	};
	const pick = useCallback(
		(revision: string, extend: boolean) =>
			setPicked((now) =>
				extend && now.kind === "revisions"
					? { kind: "revisions", anchor: now.anchor, other: revision }
					: { kind: "revisions", anchor: revision, other: revision },
			),
		[],
	);
	const nodes = useMemo(() => (changed === undefined ? [] : treeOf(changed, undefined)), [changed]);
	const navigatorOpen = navigating ?? (changed !== undefined && (many || changed.files.length === 0));

	const tree = useMemo(
		(): TreeShared | undefined =>
			listing === undefined
				? undefined
				: {
						place: listing.place,
						branch: listing.branch,
						stale,
						byFile,
						viewed,
						picked: shown?.kind === "one" ? shown.file.path : shown?.jump.path,
						folders,
						onFolder,
						onPick,
					},
		[listing, stale, byFile, viewed, shown, folders, onFolder, onPick],
	);
	return (
		<div className={styles.pane} data-changes-pane="">
			<Head
				drafts={here}
				layout={layout}
				onLayout={setLayout}
				onRefresh={onRefresh}
				session={session}
				stack={stack}
			/>
			{both ? <ScopeSwitch onScope={onScope} scope={scope} /> : null}
			<div className={styles.split}>
				<nav aria-label={messages.files} className={styles.navigator} data-open={navigatorOpen || undefined}>
					<button
						aria-expanded={navigatorOpen}
						className={styles.navigatorBar}
						data-changes-navigator=""
						onClick={() => setNavigating(!navigatorOpen)}
						type="button"
					>
						<span aria-hidden="true" className={styles.treeChevron}>
							{navigatorOpen ? <ExpandMoreIcon /> : <ChevronRightIcon />}
						</span>
						{changed === undefined ? <Text>{messages.files}</Text> : <Summary changed={changed} />}
						{shown?.kind === "one" ? <span className={styles.navigatorFile}>{shown.file.path}</span> : null}
					</button>
					<div className={styles.navigatorBody}>
						{scope === "branch" ? (
							<Revisions
								onAll={() => setPicked(ALL)}
								onPick={pick}
								picked={picked}
								range={range}
								stack={stack}
							/>
						) : null}
						{changed !== undefined ? (
							<div className={styles.navigatorSummary}>
								<Summary changed={changed} />
							</div>
						) : null}
						{changed !== undefined && tree !== undefined ? (
							<div
								data-stale={stale ? "" : undefined}
								aria-disabled={stale || undefined}
								data-changes-file-list=""
							>
								<FileTree depth={0} listed nodes={nodes} shared={tree} />
								{changed.cut ? <Text className={styles.note}>{messages.filesCut}</Text> : null}
							</div>
						) : null}
					</div>
				</nav>
				<div
					className={styles.diffs}
					data-changes-diffs=""
					inert={listing !== undefined && range !== undefined && !sameRange(listing.place.range, range)}
				>
					{range === undefined ? <Text className={styles.note}>{messages.noChanges}</Text> : null}
					{range !== undefined && files.kind === "loading" ? (
						<Text className={styles.note}>{messages.loading}</Text>
					) : null}
					{files.kind === "failed" ? <ErrorLine text={files.error} /> : null}
					{listing !== undefined ? (
						<Diffs
							byFile={byFile}
							changed={listing.changed}
							layout={layout}
							many={many}
							onAll={() => setShown(undefined)}
							onOpen={onOpen}
							onViewed={onViewed}
							opened={opened}
							place={listing.place}
							session={session}
							shown={shown}
							stale={stale}
							viewed={viewed}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}

/**
 * On a refresh of the same range, find the picked file by path. Follow only its branch of
 * the lazy tree (even if now closed); an open folder uses the same answer in the file list.
 */
async function readFiles(server: Server, place: SectionPlace, shown: Shown | undefined) {
	const { root, range } = place;
	const changed = await server.call("git.files", { root, range });
	const branch = new Map<string, Loaded<ChangedFiles>>();
	let retained: Shown | undefined;
	if (shown && sameRange(shown.place.range, range)) {
		const path = shown.kind === "one" ? shown.file.path : shown.jump.path;
		let within = changed;
		for (;;) {
			const folder = within.folders.find((folder) => path.startsWith(`${folder.path}/`));
			if (!folder) break;
			try {
				within = await server.call("git.files", { root, range, folder: folder.path });
				branch.set(folder.path, { kind: "ready", value: within, stale: false });
			} catch (error) {
				// A folder failure belongs in its row, not in place of the whole range.
				branch.set(folder.path, { kind: "failed", error: errorText(error) });
				return { place, changed, branch, retained: undefined };
			}
		}
		const file = within.files.find((file) => file.path === path);
		if (file)
			retained =
				shown.kind === "all" && changed.files.length <= MANY_FILES && within === changed
					? { ...shown, place }
					: { kind: "one", file, place };
	}
	return { place, changed, branch, retained };
}

const EMPTY: ReadonlySet<string> = new Set();

const NO_CHOICES: ReadonlyMap<string, boolean> = new Map();

/**
 * How many patches a pane asks for at once. Many at once (a refresh of every file read) would start a git for each
 * and send the page more than it reads while it draws them.
 */
const PATCHES_AT_ONCE = 4;

const NO_COMMENTS: readonly Draft[] = [];

/** What the reader does to scroll: any of it ends a jump's hold on its file. */
const READER_SCROLLS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** A range's summary: how many files changed (a new folder's counted whole), lines added and removed. */
function Summary({ changed }: { readonly changed: ChangedFiles }) {
	let count = 0;
	let additions = 0;
	let deletions = 0;
	for (const file of changed.files) {
		count++;
		additions += file.additions;
		deletions += file.deletions;
	}
	for (const folder of changed.folders) count += folder.files;
	return (
		<span className={styles.summary}>
			<Text>{messages.filesChanged(count)}</Text>
			<span className={styles.counts}>
				<span className={styles.added}>{`+${additions}`}</span>
				<span className={styles.removed}>{`−${deletions}`}</span>
			</span>
		</span>
	);
}

/**
 * The diffs side: one file's diff (picked in a long list or inside a new folder), else every listed file's in path
 * order, each open unless the reader closed it or it changed too many lines, scrolled to the file picked last; with
 * too many files for that, a line asking for a pick. The comments on files not in the range close it.
 */
function Diffs({
	changed,
	shown,
	many,
	place,
	session,
	layout,
	byFile,
	viewed,
	onViewed,
	opened,
	onOpen,
	onAll,
	stale,
}: {
	readonly changed: ChangedFiles;
	readonly shown: Shown | undefined;
	readonly many: boolean;
	readonly place: SectionPlace;
	readonly session: string;
	readonly layout: Layout;
	readonly byFile: ReadonlyMap<string, readonly Draft[]>;
	readonly viewed: ReadonlySet<string>;
	readonly onViewed: (path: string, viewed: boolean) => void;
	readonly opened: ReadonlyMap<string, boolean>;
	readonly onOpen: (path: string, open: boolean) => void;
	readonly onAll: () => void;
	readonly stale: boolean;
}) {
	const jump = shown?.kind === "all" ? shown.jump : undefined;
	const list = useRef<HTMLDivElement>(null);
	// A jump keeps its file at the top while the diffs around it load and grow (the browser's scroll anchoring keeps
	// none of them in place here), until the reader scrolls themselves.
	useEffect(() => {
		const content = list.current;
		const scroller = content?.parentElement;
		const target = jump === undefined ? null : document.getElementById(sectionId(jump.path));
		if (content === null || scroller == null || target === null) return;
		const place = () => target.scrollIntoView({ block: "start" });
		const observer = new ResizeObserver(place);
		const release = () => observer.disconnect();
		place();
		observer.observe(content);
		for (const type of READER_SCROLLS) scroller.addEventListener(type, release, { passive: true });
		return () => {
			observer.disconnect();
			for (const type of READER_SCROLLS) scroller.removeEventListener(type, release);
		};
	}, [jump]);
	const elsewhere = useMemo(() => {
		const paths = new Set(changed.files.map((file) => file.path));
		// A comment in a new folder is in this range: its file shows once picked in the list.
		const folders = changed.folders.map((folder) => `${folder.path}/`);
		return [...byFile]
			.filter(([path]) => !paths.has(path) && !folders.some((folder) => path.startsWith(folder)))
			.flatMap(([, comments]) => comments);
	}, [byFile, changed]);
	// Keep a picked section in the same keyed list when a refresh crosses the file limit.
	const one = shown?.kind === "one";
	const files = one ? [shown.file] : many ? [] : changed.files;
	const section = (file: ChangedFile) => (
		<FileSection
			file={file}
			key={file.path}
			layout={layout}
			onOpen={onOpen}
			onViewed={onViewed}
			opened={opened.get(file.path) ?? (one || file.additions + file.deletions <= MANY_LINES)}
			stale={stale}
			place={place}
			session={session}
			comments={byFile.get(file.path) ?? NO_COMMENTS}
			viewed={viewed.has(file.path)}
		/>
	);
	return (
		<div className={styles.files} data-stale={stale || undefined} ref={list}>
			{one && !many && changed.files.length > 0 ? (
				<Button
					className={styles.allFiles}
					data-changes-all-files=""
					disabled={stale}
					density="compact"
					hierarchy="tertiary"
					iconStart={<ChevronLeftIcon />}
					onClick={onAll}
				>
					{messages.allFiles}
				</Button>
			) : null}
			{!one && many ? <Text className={styles.note}>{messages.manyFiles}</Text> : null}
			{changed.files.length === 0 && changed.folders.length === 0 ? (
				<Text className={styles.note}>{messages.noChanges}</Text>
			) : null}
			{files.map(section)}
			{!one && !many && changed.folders.length > 0 ? (
				<Text className={styles.note}>{messages.foldersInList}</Text>
			) : null}
			{elsewhere.length > 0 ? (
				<section className={styles.elsewhere} data-changes-elsewhere="">
					<Text className={styles.sectionTitle}>{messages.elsewhere}</Text>
					<StaleReview value={stale}>
						{elsewhere.map((comment) => (
							<CommentCard apart="elsewhere" comment={comment} key={comment.id} session={session} />
						))}
					</StaleReview>
				</section>
			) : null}
		</div>
	);
}

/** The pane's head: branch and base, Send, the layout, Refresh. */
function Head({
	stack,
	session,
	drafts,
	layout,
	onLayout,
	onRefresh,
}: {
	readonly stack: Stack;
	readonly session: string;
	/** The session's drafts in this repository: what Send sends. */
	readonly drafts: readonly Draft[];
	readonly layout: Layout;
	readonly onLayout: (layout: Layout) => void;
	readonly onRefresh: () => void;
}) {
	const server = useServer();
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string>();
	/** Hands the drafts to the agent as one message: they are the transcript's from then on. */
	const send = async () => {
		setSending(true);
		setError(undefined);
		const comments = drafts.map(({ id: _id, root: _root, ...comment }) => comment);
		try {
			await server.call("session.sendReview", { session, review: { root: stack.root, comments } });
			dropDrafts(
				session,
				drafts.map((draft) => draft.id),
			);
		} catch (failure) {
			setError(errorText(failure));
		} finally {
			setSending(false);
		}
	};
	const branch = stack.branch === "" ? messages.detached : stack.branch;
	return (
		<header className={styles.head}>
			<div className={styles.headLine}>
				<span aria-hidden="true" className={styles.headIcon}>
					<CallSplitIcon />
				</span>
				<Text className={styles.branch} data-changes-branch="">
					<span title={branch}>{branch}</span>
					{stack.base === null ? null : (
						<span title={stack.base.name}>{messages.branchBase(stack.base.name)}</span>
					)}
				</Text>
				<div className={styles.headTools}>
					<SegmentedControl.Root<Layout>
						aria-label={messages.layout}
						density="compact"
						value={[layout]}
						onValueChange={([next]) => {
							if (next !== undefined) onLayout(next);
						}}
					>
						{(["unified", "split"] as const).map((each) => (
							<Tooltip.Root key={each}>
								<Tooltip.Trigger
									render={
										<SegmentedControl.Item
											aria-label={messages[each]}
											className={styles.layoutItem}
											data-changes-layout={each}
											value={each}
										/>
									}
								>
									{each === "unified" ? <ViewAgendaIcon /> : <ViewColumn2Icon />}
								</Tooltip.Trigger>
								<Tooltip.Portal>
									<Tooltip.Positioner>
										<Tooltip.Popup>{messages[each]}</Tooltip.Popup>
									</Tooltip.Positioner>
								</Tooltip.Portal>
							</Tooltip.Root>
						))}
					</SegmentedControl.Root>
					<Tooltip.Root>
						<Tooltip.Trigger
							render={
								<IconButton
									aria-label={messages.refresh}
									className={styles.refresh}
									data-changes-refresh=""
									hierarchy="tertiary"
									onClick={onRefresh}
								/>
							}
						>
							<RefreshIcon />
						</Tooltip.Trigger>
						<Tooltip.Portal>
							<Tooltip.Positioner>
								<Tooltip.Popup>{messages.refresh}</Tooltip.Popup>
							</Tooltip.Positioner>
						</Tooltip.Portal>
					</Tooltip.Root>
				</div>
			</div>
			{stack.base === null ? <Text className={styles.note}>{messages.noBase}</Text> : null}
			{drafts.length > 0 ? (
				<div className={styles.sendLine}>
					<Text className={styles.note}>{messages.sendHint}</Text>
					<Button
						className={styles.send}
						data-changes-send={drafts.length}
						density="compact"
						disabled={sending}
						onClick={() => void send()}
					>
						{messages.send(drafts.length)}
					</Button>
				</div>
			) : null}
			<ErrorLine text={error} />
		</header>
	);
}

/** The switch between the uncommitted changes and the branch. */
function ScopeSwitch({ scope, onScope }: { readonly scope: Scope; readonly onScope: (scope: Scope) => void }) {
	return (
		<SegmentedControl.Root<Scope>
			aria-label={messages.scope}
			className={styles.scope}
			density="compact"
			value={[scope]}
			onValueChange={([next]) => {
				if (next !== undefined) onScope(next);
			}}
		>
			{SCOPES.map((each) => (
				<SegmentedControl.Item data-changes-scope={each} key={each} value={each}>
					{each === "uncommitted" ? messages.uncommitted : messages.branchScope}
				</SegmentedControl.Item>
			))}
		</SegmentedControl.Root>
	);
}

/** How many commits the list shows before the reader asks for all of them. */
const FOLDED_COMMITS = 5;

/**
 * The commits to pick a range from: all changes (with what is uncommitted), then each commit, newest first, the first
 * `FOLDED_COMMITS` until the reader asks for all.
 */
function Revisions({
	stack,
	picked,
	range,
	onAll,
	onPick,
}: {
	readonly stack: Stack;
	readonly picked: Picked;
	readonly range: RevisionRange | undefined;
	readonly onAll: () => void;
	readonly onPick: (revision: string, extend: boolean) => void;
}) {
	const { revisions } = stack;
	const inRange = useMemo(() => {
		if (range === undefined) return new Set<string>();
		const from = revisions.findIndex((revision) => revision.revision === range.from);
		const to = revisions.findIndex((revision) => revision.revision === range.to);
		return new Set(revisions.slice(to, from + 1).map((revision) => revision.revision));
	}, [revisions, range]);
	const [unfolded, setUnfolded] = useState(false);
	const commits = revisions.filter((revision) => revision.kind === "commit");
	const listed = unfolded ? commits : commits.slice(0, FOLDED_COMMITS);
	return (
		<nav className={styles.revisions} aria-label={messages.commits(commits.length)}>
			<button
				aria-pressed={picked.kind === "all"}
				className={styles.revision}
				data-picked={picked.kind === "all" || undefined}
				data-changes-all=""
				onClick={onAll}
				type="button"
			>
				<span className={styles.revisionTitle}>{messages.allChanges}</span>
				<span className={styles.revisionMeta}>{messages.commits(commits.length)}</span>
			</button>
			{listed.map((revision) => (
				<RevisionRow
					key={revision.revision}
					onPick={onPick}
					picked={picked.kind === "revisions" && inRange.has(revision.revision)}
					revision={revision}
				/>
			))}
			{listed.length < commits.length ? (
				<Button
					className={styles.allCommits}
					data-changes-all-commits=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => setUnfolded(true)}
				>
					{messages.allCommits(commits.length)}
				</Button>
			) : null}
			{stack.cut && listed.length === commits.length ? (
				<Text className={styles.note}>{messages.stackCut}</Text>
			) : null}
			{commits.length > 1 ? <Text className={styles.hint}>{messages.pickHint}</Text> : null}
		</nav>
	);
}

/** One commit to pick: its short id, title, author and age. */
const RevisionRow = memo(function RevisionRow({
	revision,
	picked,
	onPick,
}: {
	readonly revision: Revision;
	readonly picked: boolean;
	readonly onPick: (revision: string, extend: boolean) => void;
}) {
	return (
		<button
			aria-pressed={picked}
			className={styles.revision}
			data-picked={picked || undefined}
			data-changes-revision={revision.revision}
			onClick={(event) => onPick(revision.revision, event.shiftKey)}
			type="button"
		>
			<code className={styles.sha}>{revision.short}</code>
			<span className={styles.revisionTitle}>{revision.title}</span>
			<span className={styles.revisionMeta}>
				{revision.author} · <TimeAgo at={revision.at} />
			</span>
		</button>
	);
});

/** The range `picked` names in `revisions` (all of them for `all`, or a pick no longer there); none without any. */
function rangeOf(revisions: readonly Revision[], picked: Picked): RevisionRange | undefined {
	const newest = revisions[0];
	const oldest = revisions.at(-1);
	if (newest === undefined || oldest === undefined) return undefined;
	if (picked.kind === "revisions") {
		const a = revisions.findIndex((revision) => revision.revision === picked.anchor);
		const b = revisions.findIndex((revision) => revision.revision === picked.other);
		// Newest first: the larger index is the older end.
		if (a !== -1 && b !== -1)
			return { from: revisions[Math.max(a, b)]!.revision, to: revisions[Math.min(a, b)]!.revision };
	}
	return { from: oldest.revision, to: newest.revision };
}

/** Show changes: the session's Changes pane, shown. */
export const ShowChanges = defineCommand({
	id: "changes.open",
	title: messages.open,
	icon: DifferenceIcon,
	searchTerms: ["Diff", "Git", "Review", "Comments"],
});

defineSessionBuiltin({ command: ShowChanges, run: ({ panes }) => panes.open("changes") });

definePane({
	kind: "changes",
	title: messages.title,
	icon: DifferenceIcon,
	component: ChangesPane,
	// Drawing it again reads the repository and the patches anew and drops the range, the layout, Viewed and the
	// scroll: kept mounted while another view shows.
	keepMounted: true,
});
