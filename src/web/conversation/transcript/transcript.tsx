// A conversation's transcript: its rows, derived from its state, in the list. The rows are recomputed with every
// event; the cache keeps each unchanged row the same object, so only the rows that changed render. Over the list, while
// it is open, Find in conversation's bar.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HeldSend, useConversationPlace } from "../conversation-place.ts";
import { KeptValues } from "../model/kept.ts";
import { conversationRows, type Row } from "../model/rows.ts";
import type { ConversationState } from "../model/state.ts";
import { publishShown, unpublishShown } from "../steps/shown.ts";
import { useDetail } from "./detail.ts";
import { FindBar } from "./find/find-bar.tsx";
import { useFind } from "./find/use-find.ts";
import { PlainList } from "./list/plain-list.tsx";
import { messages } from "./messages.ts";
import { useNoticeChoice } from "./notice-choice.ts";
import { openedTexts, Reveals } from "./reveals.ts";
import { OwnCommandContext } from "./rows/bash-row.tsx";
import { renderRow } from "./rows/row-view.tsx";
import styles from "./transcript.module.css";
import { RevealsContext } from "./transcript-context.ts";

const anchorOf = (row: Row) => row.key;
const noAlias = () => undefined;
const notCommitted = () => false;
const nothing = () => {};

/**
 * The transcript of `state`: `held` are messages the page keeps until a compaction ends, `ownCommand` the `!` command
 * this page started while it runs.
 */
export function Transcript(props: {
	readonly state: ConversationState;
	readonly held: readonly HeldSend[];
	readonly ownCommand: string | undefined;
}) {
	const { state, held, ownCommand } = props;
	const { session, conversation, cwd } = useConversationPlace();
	const detail = useDetail();
	const [kept] = useState(() => new KeptValues());
	const heldTexts = useMemo(() => held.map((each) => each.text), [held]);
	const drawn = useRef<readonly Row[]>([]);
	const notices = useNoticeChoice(state, drawn);
	const rows = useMemo(
		() => conversationRows(state, detail, kept, heldTexts, notices),
		[state, detail, kept, heldTexts, notices],
	);
	useLayoutEffect(() => {
		drawn.current = rows;
	});
	const [reveals] = useState(() => new Reveals(openedTexts(rows)));
	// Before the rows render: an answer that came since the last render is written in from its first letter.
	reveals.arrived(rows);
	useLayoutEffect(() => publishShown(session, conversation, { rows, cwd }), [session, conversation, rows, cwd]);
	useLayoutEffect(() => () => unpublishShown(session, conversation), [session, conversation]);
	const scroller = useRef<HTMLDivElement | null>(null);
	const [setScroller] = useState(() => (element: HTMLDivElement | null) => {
		scroller.current = element;
	});
	const find = useFind(rows, scroller);
	const { activity } = state.session;
	return (
		<RevealsContext value={reveals}>
			<OwnCommandContext value={ownCommand}>
				<div className={styles.transcript}>
					<PlainList
						rows={rows}
						renderRow={renderRow}
						anchorOf={anchorOf}
						anchorAliasOf={noAlias}
						restoreAnchor={notCommitted}
						deferEarlier={false}
						earlier={false}
						growing={activity.running || activity.bash}
						onEarlier={nothing}
						reveal={find.reveal}
						scrollerRef={setScroller}
						toEndLabel={messages.toEnd}
					/>
					{find.bar === undefined ? null : <FindBar {...find.bar} />}
				</div>
			</OwnCommandContext>
		</RevealsContext>
	);
}
