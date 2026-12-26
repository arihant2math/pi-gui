// From Pi Roam (plugins/vcs/file-section.tsx): the comments are the person's drafts, and a path opens nothing.
//
// One changed file in the Changes pane (`FileSection`): its head (how it changed, its path, its added and removed
// lines, its comments, All lines, Viewed, collapse) over its diff. The patch is asked only once the open section stayed
// near the screen for a moment, through the pane's slots (`LoadSlots`), so a range of many files asks for the ones read
// and a scroll past them asks for none; a patch too large to draw fast shows on request. A line number selects lines
// for a comment (Shift extends); the form shows under the selection's last line, the file's comments under theirs, and
// the comments whose lines are gone above the diff, marked outdated.

import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { ChevronRightIcon } from "@earendil-works/elanor-icons-react/chevron-right";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { Button, IconButton, Text } from "@earendil-works/elanor-react";
import { memo, type ReactNode, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChangedFile, FilePatch, FileStatus, RevisionRange } from "../../protocol/changes.ts";
import { codeLanguage } from "../kit/code/code-language.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { useServer } from "../transport/server.ts";
import { placeComments } from "./anchors.ts";
import styles from "./changes.module.css";
import { CommentCard, CommentForm, dedented, StaleReview } from "./comments.tsx";
import { DiffLines, type Layout, type Selection } from "./diff-lines.tsx";
import { addDraft, type Draft, QUOTE_LINES_MAX } from "./drafts.ts";
import { type Loaded, type LoadSlots, useLoad } from "./load.ts";
import { messages } from "./messages.ts";
import { type DiffRow, type ParsedPatch, parsePatch } from "./patch.ts";

/** Where a section's file is: the repository's root and the range shown. */
export type SectionPlace = {
	readonly root: string;
	readonly range: RevisionRange;
	/** Counts the pane's reads: a new one asks the patch again. */
	readonly generation: number;
	/** The pane's slots its patches load through. */
	readonly slots: LoadSlots;
};

/** Whether two reads show the same revisions, even after a refresh. */
export function sameRange(a: RevisionRange, b: RevisionRange): boolean {
	return a.from === b.from && a.to === b.to;
}

/** One changed file (see the file's head). */
export const FileSection = memo(function FileSection({
	file,
	stale,
	place,
	session,
	comments,
	layout,
	viewed,
	onViewed,
	opened,
	onOpen,
}: {
	readonly file: ChangedFile;
	readonly stale: boolean;
	readonly place: SectionPlace;
	readonly session: string;
	/** The session's drafts on this file. */
	readonly comments: readonly Draft[];
	readonly layout: Layout;
	readonly viewed: boolean;
	readonly onViewed: (path: string, viewed: boolean) => void;
	/** The section shows its diff (unless viewed): the reader's choice, else the pane's default for the file. */
	readonly opened: boolean;
	readonly onOpen: (path: string, open: boolean) => void;
}) {
	const server = useServer();
	const [whole, setWhole] = useState(false);
	const near = useNear();
	const open = opened && !viewed;
	const { path, previous } = file;
	const request = useMemo(() => ({ place, path, previous, whole }), [place, path, previous, whole]);
	const patch = useLoad(
		near.seen && !file.binary ? request : undefined,
		async ({ place: { root, range, slots }, path, previous, whole }, signal) => {
			const patch = await slots.run(
				() => server.call("git.patch", { root, range, path, previous, full: whole }),
				signal,
			);
			return { ...patch, range };
		},
		open && !stale,
	);
	// The header stays when the body closes. Only a complete, current patch can rule out context
	// for a mode change or rename; even a one-sided change can still have unchanged lines.
	const text = patch.kind === "ready" ? patch.value.text : undefined;
	const parsed = useMemo(
		() => (text !== undefined && text.length <= LARGE_PATCH ? parsePatch(text) : undefined),
		[text],
	);
	const metadataOnly =
		patch.kind === "ready" &&
		!patch.stale &&
		!patch.value.cut &&
		parsed !== undefined &&
		parsed.rows.length === 0 &&
		parsed.notes.length > 0;
	const canShowContext = !file.binary && file.status !== "added" && file.status !== "deleted" && !metadataOnly;
	const added = file.additions > 0 ? `+${file.additions}` : "";
	const removed = file.deletions > 0 ? `−${file.deletions}` : "";
	return (
		<section className={styles.file} data-changes-file={path} id={sectionId(path)} ref={near.ref}>
			<header className={styles.fileHead}>
				<IconButton
					aria-expanded={open}
					aria-label={open ? messages.collapse : messages.expand}
					className={styles.chevron}
					disabled={stale}
					hierarchy="tertiary"
					onClick={() => (viewed ? onViewed(path, false) : onOpen(path, !open))}
				>
					{open ? <ExpandMoreIcon /> : <ChevronRightIcon />}
				</IconButton>
				<StatusLetter status={file.status} />
				<span className={styles.fileLabel} data-long={added.length + removed.length > 10 || undefined}>
					<span className={styles.filePath} title={path}>
						<PathText path={path} />
					</span>
					<span className={styles.counts}>
						{added && <span className={styles.added}>{added}</span>}
						{removed && <span className={styles.removed}>{removed}</span>}
					</span>
					{comments.length > 0 ? <span className={styles.commentCount}>{comments.length}</span> : null}
				</span>
				<span className={styles.fileTools}>
					{canShowContext ? (
						<Button
							aria-label={messages.allLinesFor(path)}
							aria-pressed={whole}
							className={styles.allLines}
							disabled={stale}
							data-changes-whole={whole ? "on" : "off"}
							density="compact"
							hierarchy="tertiary"
							iconStart={whole ? <CheckIcon /> : undefined}
							onClick={() => setWhole(!whole)}
						>
							{messages.allLines}
						</Button>
					) : null}
					<label className={styles.viewed}>
						<input
							checked={viewed}
							data-changes-viewed=""
							disabled={stale}
							onChange={(event) => onViewed(path, event.target.checked)}
							type="checkbox"
						/>
						{messages.viewed}
					</label>
				</span>
			</header>
			{previous === undefined || !open ? null : (
				<Text className={styles.note}>{messages.renamedFrom(previous)}</Text>
			)}
			{open ? (
				<StaleReview value={stale || (patch.kind === "ready" && patch.stale)}>
					<FileBody
						file={file}
						preview={parsed}
						patch={patch}
						place={place}
						session={session}
						comments={comments}
						layout={layout}
					/>
				</StaleReview>
			) : null}
		</section>
	);
});

/** The element id of a file's section: what the file list scrolls to. */
export function sectionId(path: string): string {
	return `changes-file-${encodeURIComponent(path)}`;
}

/** A file's diff, its comments and the comment being written, once its patch came. */
function FileBody({
	file,
	preview,
	patch,
	place,
	session,
	comments,
	layout,
}: {
	readonly file: ChangedFile;
	readonly preview: ParsedPatch | undefined;
	readonly patch: Loaded<FilePatch & { readonly range: RevisionRange }>;
	readonly place: SectionPlace;
	readonly session: string;
	readonly comments: readonly Draft[];
	readonly layout: Layout;
}) {
	const stale = use(StaleReview);
	const [draft, setDraft] = useState<Writing>();
	const [large, setLarge] = useState<"held" | "shown">("held");
	const text = patch.kind === "ready" ? patch.value.text : undefined;
	const held = text !== undefined && text.length > LARGE_PATCH && large === "held";
	const parsed = useMemo(
		() => preview ?? (text === undefined || held ? undefined : parsePatch(text)),
		[preview, text, held],
	);
	const placed = useMemo(
		() => (parsed === undefined ? undefined : placeComments(parsed.rows, comments)),
		[parsed, comments],
	);
	const cards = useCardContainers(comments, parsed);
	const rows = parsed?.rows;
	// The draft belongs to the range and the actual lines the reader picked, not whatever
	// happens to be at the same line numbers when the next patch arrives.
	const { root, range } = place;
	const here = draft !== undefined && sameRange(draft.range, range);
	const selectionRow = useMemo(
		() => (rows && draft && draft.previous === file.previous ? matchingEnd(rows, draft) : undefined),
		[rows, draft, file.previous],
	);
	if (draft && !here && !stale) setDraft(undefined);
	// A stale-only change must not redraw every block of code. Check the last committed
	// state when a line is pressed instead of changing the handler passed to DiffLines.
	const blocked = useRef(stale);
	const body = useRef<HTMLDivElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a layout switch replaces the gutter buttons.
	useLayoutEffect(() => {
		blocked.current = stale;
		// Browsers without CSS interactivity need native disabled buttons instead.
		if (!stale || !rows || window.CSS.supports("interactivity: inert")) return;
		const buttons = body.current!.querySelectorAll<HTMLButtonElement>("[data-changes-line]");
		for (const button of buttons) button.disabled = true;
		return () => {
			for (const button of buttons) button.disabled = false;
		};
	}, [stale, rows, layout]);
	// The press that extends the lines takes the keyboard to a line's number, and the form moves under its new last
	// line, which takes the keyboard from anything in it: once it stands there, the comment being written has it again.
	const extended = useRef(false);
	useLayoutEffect(() => {
		if (extended.current) draft?.container.querySelector("textarea")?.focus();
		extended.current = false;
	}, [draft]);
	const onSelect = useCallback(
		(next: Selection, extend: boolean) => {
			if (blocked.current || rows === undefined) return;
			const now = selectionRow === undefined || !here ? undefined : draft;
			const extending = extend && now?.side === next.side;
			const selection = extending
				? { side: next.side, from: Math.min(now.from, next.from), to: Math.max(now.to, next.to) }
				: next;
			if (now?.side === selection.side && now.from === selection.from && now.to === selection.to) return;
			setDraft({
				...selection,
				root,
				range,
				path: file.path,
				previous: file.previous,
				lines: selectedLines(rows, selection),
				container: extending ? now.container : document.createElement("div"),
			});
			extended.current = extending;
		},
		[draft, root, range, file.path, file.previous, rows, selectionRow, here],
	);
	const under = useCallback(
		(row: number): ReactNode => (
			<>
				{placed?.at.get(row)?.map(({ id }) => (
					<Slot key={id} container={cards.get(id)!} />
				))}
				{row === selectionRow && draft !== undefined ? <Slot container={draft.container} /> : null}
			</>
		),
		[placed, cards, selectionRow, draft],
	);
	const underRows = useMemo(() => {
		const found = new Set<number>(placed?.at.keys() ?? []);
		if (selectionRow !== undefined) found.add(selectionRow);
		return found;
	}, [placed, selectionRow]);
	let notice: ReactNode;
	if (file.binary) notice = <Text className={styles.note}>{messages.binary}</Text>;
	else if (patch.kind === "loading") notice = <Text className={styles.note}>{messages.loading}</Text>;
	else if (patch.kind === "failed") notice = <ErrorLine text={patch.error} />;
	else if (held)
		notice = (
			<div className={styles.largeLine}>
				<Text className={styles.note}>{messages.largeDiff(Math.round(patch.value.text.length / 1024))}</Text>
				<Button
					data-changes-show-large=""
					disabled={stale}
					density="compact"
					hierarchy="secondary"
					onClick={() => setLarge("shown")}
				>
					{messages.showDiff}
				</Button>
			</div>
		);

	const apart = new Set(placed?.outdated);
	const outdated = draft !== undefined && selectionRow === undefined;
	const binary = parsed?.notes.some((note) => note.kind === "binary");
	return (
		<div
			className={styles.fileBody}
			data-stale={(patch.kind === "ready" && patch.stale) || undefined}
			inert={patch.kind === "ready" && !sameRange(patch.value.range, range)}
			ref={body}
		>
			{apart.size === 0 && !outdated ? null : (
				<div className={styles.apart}>
					{placed?.outdated.map(({ id }) => (
						<Slot key={id} container={cards.get(id)!} />
					))}
					{outdated ? <Slot container={draft.container} /> : null}
				</div>
			)}
			{parsed === undefined ? (
				notice
			) : binary ? (
				<Text className={styles.note}>{messages.binary}</Text>
			) : parsed.rows.length === 0 ? (
				<Text className={styles.note}>{messages.noTextChange}</Text>
			) : (
				<DiffLines
					language={codeLanguage(file.path)}
					layout={layout}
					onSelect={onSelect}
					parsed={parsed}
					selection={selectionRow === undefined ? undefined : draft}
					under={under}
					underRows={underRows}
				/>
			)}
			{/* After the rows: the first render of a form can focus its field in place. */}
			{comments.map((comment) => {
				const container = cards.get(comment.id);
				return (
					container &&
					createPortal(
						<CommentCard
							apart={apart.has(comment) ? "outdated" : undefined}
							comment={comment}
							session={session}
						/>,
						container,
						comment.id,
					)
				);
			})}
			{draft &&
				createPortal(
					<NewComment
						draft={draft}
						session={session}
						outdated={outdated}
						close={() => setDraft((now) => (now === draft ? undefined : now))}
					/>,
					draft.container,
				)}
			{patch.kind === "ready" && parsed !== undefined && patch.value.cut ? (
				<Text className={styles.note}>{messages.patchCut}</Text>
			) : null}
		</div>
	);
}

/** A form and its save belong to one draft, even when it moves between rows or its lines disappear. */
function NewComment({
	draft,
	session,
	outdated,
	close,
}: {
	readonly draft: Writing;
	readonly session: string;
	readonly outdated: boolean;
	readonly close: () => void;
}) {
	const { root, path, side, from: line, to: endLine } = draft;
	const quote = draft.lines.slice(0, QUOTE_LINES_MAX).map((line) => line.text);
	return (
		<>
			{outdated ? (
				<>
					<Text>{messages.outdated}</Text>
					<pre className={styles.quote}>{dedented(quote)}</pre>
				</>
			) : null}
			<CommentForm
				heading={messages.commentOn(line, endLine)}
				onClose={close}
				onSave={
					outdated ? undefined : (body) => addDraft(session, { root, path, side, line, endLine, quote, body })
				}
			/>
		</>
	);
}

/**
 * As for panes moving between groups, a change of layout moves only the containers.
 * Keep one per comment while it is here; a render React drops changes none.
 */
function useCardContainers(comments: readonly Draft[], parsed: ParsedPatch | undefined) {
	const previous = useRef<ReadonlyMap<string, HTMLElement>>(undefined);
	const visible = parsed !== undefined;
	const containers = useMemo(() => {
		const next = new Map<string, HTMLElement>();
		for (const { id } of comments) {
			const kept = previous.current?.get(id);
			if (kept) next.set(id, kept);
			else if (visible) next.set(id, document.createElement("div"));
		}
		return next;
	}, [comments, visible]);
	useLayoutEffect(() => {
		previous.current = containers;
	}, [containers]);
	return containers;
}

/**
 * The longest patch drawn as it comes: a longer one (generated data, a minified file) is parsed, colored and drawn on
 * request, so one file never holds up the page.
 */
const LARGE_PATCH = 256 * 1024;

/** A comment or form's place under a line or above the diff. */
function Slot({ container }: { readonly container: HTMLElement }) {
	const attach = useCallback(
		(node: HTMLDivElement | null) => {
			// Strict Mode replays refs. Re-attaching an already mounted form loses focus.
			if (node && container.parentElement !== node) node.replaceChildren(container);
		},
		[container],
	);
	return <div ref={attach} />;
}

type Line = Extract<DiffRow, { kind: "line" }>;

/** The comment being written: the lines picked for it, where they are, and the element its form lives in. */
type Writing = Selection & {
	readonly root: string;
	readonly path: string;
	readonly range: RevisionRange;
	readonly previous: string | undefined;
	readonly lines: readonly Line[];
	readonly container: HTMLElement;
};

function selectedLines(rows: readonly DiffRow[], selection: Selection): Line[] {
	return rows.filter((row): row is Line => {
		if (row.kind !== "line") return false;
		const number = row[selection.side];
		return number !== undefined && number >= selection.from && number <= selection.to;
	});
}

/** Match the full selection, including line numbers across hunk gaps, not just its capped quote. */
function matchingEnd(rows: readonly DiffRow[], draft: Writing): number | undefined {
	const lines = selectedLines(rows, draft);
	if (lines.length !== draft.lines.length) return undefined;
	for (const [index, line] of lines.entries()) {
		const old = draft.lines[index]!;
		if (line[draft.side] !== old[draft.side] || line.text !== old.text) return undefined;
	}
	return rows.indexOf(lines.at(-1)!);
}

/** A file's status as a letter, its word as its title. */
export function StatusLetter({ status }: { readonly status: FileStatus }) {
	return (
		<span className={styles.status} data-status={status} title={messages.status(status)}>
			{STATUS_LETTERS[status]}
		</span>
	);
}

const STATUS_LETTERS: Readonly<Record<FileStatus, string>> = {
	added: "A",
	modified: "M",
	deleted: "D",
	renamed: "R",
	copied: "C",
	typechange: "T",
};

/** A path with its folder quiet and its name plain. */
export function PathText({ path }: { readonly path: string }) {
	const cut = path.lastIndexOf("/");
	return (
		<>
			{cut === -1 ? null : <span className={styles.folder}>{path.slice(0, cut + 1)}</span>}
			<span className={styles.name}>{path.slice(cut + 1)}</span>
		</>
	);
}

/**
 * Whether a section stayed near the screen (a screen's height above or below) for `NEAR_DWELL_MS` once: then its
 * patch is asked. A section a scroll only passes (a jump through the file list) asks for nothing.
 */
function useNear(): { readonly ref: (element: HTMLElement | null) => void; readonly seen: boolean } {
	const [seen, setSeen] = useState(false);
	const [mounted, setMounted] = useState<HTMLElement | null>(null);
	const ref = useCallback((node: HTMLElement | null) => setMounted(node), []);
	useEffect(() => {
		if (mounted === null || seen) return;
		let dwell: ReturnType<typeof setTimeout> | undefined;
		const observer = new IntersectionObserver(
			(entries) => {
				const near = entries.at(-1)?.isIntersecting ?? false;
				if (near && dwell === undefined) dwell = setTimeout(() => setSeen(true), NEAR_DWELL_MS);
				if (!near && dwell !== undefined) {
					clearTimeout(dwell);
					dwell = undefined;
				}
			},
			{ rootMargin: "100% 0px" },
		);
		observer.observe(mounted);
		return () => {
			observer.disconnect();
			clearTimeout(dwell);
		};
	}, [mounted, seen]);
	return useMemo(() => ({ ref, seen }), [ref, seen]);
}

/** How long a section stays near the screen before its patch is asked. */
const NEAR_DWELL_MS = 150;
