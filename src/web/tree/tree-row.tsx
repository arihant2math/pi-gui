// One row of the Tree pane: where it stands in the tree (its guides: branches passing by, its own join to its branch
// point), a fold for a branch's start, a dot while it is on the way to the leaf, its label, its entry's words (a
// tool's result as its call, in the transcript's words), and at its end "You're here" on the leaf and its actions.
// Under it, in place, what selecting it asks or says.

import { BookmarkIcon } from "@earendil-works/elanor-icons-react/bookmark";
import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { ChevronRightIcon } from "@earendil-works/elanor-icons-react/chevron-right";
import { CompressIcon } from "@earendil-works/elanor-icons-react/compress";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { MoreHorizIcon } from "@earendil-works/elanor-icons-react/more-horiz";
import { TerminalIcon } from "@earendil-works/elanor-icons-react/terminal";
import { Chip, IconButton, InlineCode } from "@earendil-works/elanor-react";
import { memo, type ReactNode } from "react";
import { CallIcon, CallWords, callLabel } from "../conversation/index.ts";
import { useModelName } from "../models/model-name.ts";
import { LabelField } from "./label-field.tsx";
import { messages } from "./messages.ts";
import type { TreeRow } from "./model/rows.ts";
import type { EntryWords } from "./model/words.ts";
import styles from "./tree.module.css";

/** What a row asks of the pane; the same functions for every row and render. */
export interface RowActs {
	select(id: string): void;
	toggleFold(id: string): void;
	openMenu(id: string, anchor: Element): void;
	saveLabel(id: string, label: string | undefined): void;
	/** `byKey`: the focus was in the field, and goes to the tree. */
	endLabel(byKey: boolean): void;
}

/** What a row is given. */
export interface TreeRowProps {
	readonly row: TreeRow;
	/** Where its session works: a call's paths are shown from there. */
	readonly session: string;
	readonly cwd: string;
	/** The keyboard's row. */
	readonly cursor: boolean;
	/** Its label is being edited. */
	readonly labeling: boolean;
	/** When labels were set shows after them. */
	readonly labelTimes: boolean;
	/** What stands under it: pi's question, a summary being written, a quiet line. */
	readonly aside: ReactNode;
	readonly acts: RowActs;
}

/**
 * How many indentation columns a row draws: its innermost ones. A session gone back many times nests as deep, and
 * its words must keep their room; the rows past this depth stand at it.
 */
const MAX_GUIDES = 10;

/** A row's id in the page, which the tree names as the keyboard's row. */
export function rowElementId(id: string): string {
	return `tree-row-${id}`;
}

/** One row (see the file's head). */
export const TreeRowView = memo(function TreeRowView(props: TreeRowProps) {
	const { row, cursor, labeling, acts } = props;
	const { id, node, words } = row;
	return (
		// biome-ignore lint/a11y/useFocusableInteractive: the tree holds the focus and names this row as its active one.
		// biome-ignore lint/a11y/useKeyWithClickEvents: the tree's keys act on its active row.
		<div
			aria-current={row.here ? "location" : undefined}
			aria-expanded={row.foldable ? !row.folded : undefined}
			aria-level={row.guides.length + 1}
			aria-selected={cursor}
			className={styles.row}
			data-kind={words.kind}
			data-tree-here={row.here ? "" : undefined}
			data-tree-path={row.onPath ? "" : undefined}
			data-tree-row={id}
			id={rowElementId(id)}
			onClick={() => acts.select(id)}
			role="treeitem"
		>
			<span aria-hidden="true" className={styles.guides}>
				{row.guides.slice(-MAX_GUIDES).map((guide, column) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a column is its place.
					<span className={styles.guide} data-guide={guide} key={column} />
				))}
			</span>
			<span className={styles.slot}>
				{row.foldable ? (
					<button
						aria-label={row.folded ? messages.unfold : messages.fold}
						className={styles.fold}
						data-tree-fold=""
						onClick={(event) => {
							event.stopPropagation();
							acts.toggleFold(id);
						}}
						tabIndex={-1}
						type="button"
					>
						{row.folded ? <ChevronRightIcon /> : <ExpandMoreIcon />}
					</button>
				) : row.onPath ? (
					<span aria-hidden="true" className={styles.dot} />
				) : null}
			</span>
			<span className={styles.body}>
				{labeling ? (
					<LabelField label={node.label} onEnd={acts.endLabel} onSave={(label) => acts.saveLabel(id, label)} />
				) : (
					<>
						{node.label === undefined ? null : (
							<Chip.Root className={styles.label} data-tree-label="" density="compact" variant="soft">
								<Chip.Icon>
									<BookmarkIcon />
								</Chip.Icon>
								<Chip.Label>{node.label}</Chip.Label>
							</Chip.Root>
						)}
						{props.labelTimes && node.labelAt !== undefined ? (
							<time className={styles.quiet} dateTime={node.labelAt}>
								{messages.labelTime(Date.parse(node.labelAt), Date.now())}
							</time>
						) : null}
						<Words cwd={props.cwd} session={props.session} words={words} />
					</>
				)}
			</span>
			<span className={styles.end}>
				{row.folded && row.hidden > 0 ? <span className={styles.quiet}>{messages.hidden(row.hidden)}</span> : null}
				{row.here ? (
					<span className={styles.here} data-tree-here-words="">
						{messages.here}
					</span>
				) : null}
				<IconButton
					aria-label={messages.entryActions}
					className={styles.more}
					data-tree-more=""
					density="compact"
					onClick={(event) => {
						event.stopPropagation();
						acts.openMenu(id, event.currentTarget);
					}}
					tabIndex={-1}
				>
					<MoreHorizIcon />
				</IconButton>
			</span>
			{props.aside === null || props.aside === undefined ? null : (
				// biome-ignore lint/a11y/noStaticElementInteractions: a press inside what the row asks is not a press on the row.
				// biome-ignore lint/a11y/useKeyWithClickEvents: as above; its own controls take the keys.
				<div className={styles.aside} data-tree-aside="" onClick={(event) => event.stopPropagation()}>
					{props.aside}
				</div>
			)}
		</div>
	);
}, sameRow);

/** Whether two renders of a row draw the same: the tree is built anew with every entry, its rows mostly as before. */
function sameRow(a: TreeRowProps, b: TreeRowProps): boolean {
	const x = a.row;
	const y = b.row;
	return (
		a.cursor === b.cursor &&
		a.labeling === b.labeling &&
		a.labelTimes === b.labelTimes &&
		a.aside === b.aside &&
		a.acts === b.acts &&
		a.cwd === b.cwd &&
		x.words === y.words &&
		x.node.label === y.node.label &&
		x.node.labelAt === y.node.labelAt &&
		x.onPath === y.onPath &&
		x.here === y.here &&
		x.foldable === y.foldable &&
		x.folded === y.folded &&
		x.hidden === y.hidden &&
		x.guides.length === y.guides.length &&
		x.guides.every((guide, at) => guide === y.guides[at])
	);
}

/** A change of model, naming the model as the composer's picker does. */
function SwitchedTo({ provider, id }: { provider: string; id: string }) {
	return messages.switchedTo(useModelName(provider, id));
}

/** An entry's words on one line, cut short where the row ends. */
function Words({ words, session, cwd }: { words: EntryWords; session: string; cwd: string }) {
	const { kind, lead, text } = words;
	if (words.call !== undefined) {
		const label = callLabel(words.call, { session, cwd });
		return (
			<span className={styles.words}>
				<CallIcon kind={label.kind} />
				<span className={styles.text}>
					<CallWords label={label} />
				</span>
			</span>
		);
	}
	return (
		<span className={styles.words} data-failed={words.failed ? "" : undefined}>
			{kind === "compaction" ? <CompressIcon /> : kind === "summary" ? <CallSplitIcon /> : null}
			{kind === "command" ? <TerminalIcon /> : null}
			{lead === undefined ? null : <span className={styles.lead}>{lead}</span>}
			<span className={styles.text} dir="auto">
				{kind === "command" ? (
					<InlineCode variant="plain">{text}</InlineCode>
				) : words.model === undefined ? (
					text
				) : (
					<SwitchedTo id={words.model.id} provider={words.model.provider} />
				)}
			</span>
		</span>
	);
}
