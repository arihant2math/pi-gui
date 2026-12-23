// A conversation's transcript: its rows, derived from its state, in the list. The rows are recomputed with every
// event; the cache keeps each unchanged row the same object, so only the rows that changed render.

import { useLayoutEffect, useMemo, useState } from "react";
import { type HeldSend, useConversationPlace } from "../conversation-place.ts";
import { KeptValues } from "../model/kept.ts";
import { conversationRows, type Row } from "../model/rows.ts";
import type { ConversationState } from "../model/state.ts";
import { publishShown, unpublishShown } from "../steps/shown.ts";
import { useDetail } from "./detail.ts";
import { PlainList } from "./list/plain-list.tsx";
import { messages } from "./messages.ts";
import { openedTexts, Reveals } from "./reveals.ts";
import { OwnCommandContext } from "./rows/bash-row.tsx";
import { renderRow } from "./rows/row-view.tsx";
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
	const rows = useMemo(() => conversationRows(state, detail, kept, heldTexts), [state, detail, kept, heldTexts]);
	const [reveals] = useState(() => new Reveals(openedTexts(rows)));
	// Before the rows render: an answer that came since the last render is written in from its first letter.
	reveals.arrived(rows);
	useLayoutEffect(() => publishShown(session, conversation, { rows, cwd }), [session, conversation, rows, cwd]);
	useLayoutEffect(() => () => unpublishShown(session, conversation), [session, conversation]);
	const { activity } = state.session;
	return (
		<RevealsContext value={reveals}>
			<OwnCommandContext value={ownCommand}>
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
					toEndLabel={messages.toEnd}
				/>
			</OwnCommandContext>
		</RevealsContext>
	);
}
