// From Pi Roam (apps/roam/plugins/subagents/subagents-bar.tsx): the subagents are the main conversation's own state
// (`SessionState.subagents`), a row opens the Subagent pane, and the title is always "Subagents".
//
// The subagents' summary: one chip above the session's composer saying what the subagents do: while any works the
// agents' working mark runs and it counts them ("Subagents · 3 running"); at rest the same mark still and how many
// there are ("Subagents · 8"); failed ones counted in either ("· 1 failed"). A run that ends holds the working look a
// moment (`SETTLE_MS`), so a subagent continued at once never flickers it. Its press opens the list in a popover over
// the conversation, as wide as the composer and above it, at most about nine rows high (it scrolls past them); a
// row's press closes it and opens its subagent in a pane. Nothing while the session has no subagent.

import { Chip } from "@earendil-works/elanor-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SessionState, Subagent } from "../../protocol/session.ts";
import { WorkingMark } from "../conversation/index.ts";
import { Popover } from "../kit/overlays.ts";
import { usePanes } from "../panes/panes.ts";
import { AgentList } from "./agent-list.tsx";
import { type Counts, countsOf, summaryWords } from "./agents.ts";
import { useNoteAgents } from "./known-agents.ts";
import { messages } from "./messages.ts";
import styles from "./subagents-bar.module.css";

/** What the summary takes: the session and its main conversation's state. */
interface BarProps {
	readonly session: string;
	readonly state: SessionState;
}

/** The summary and its list for `session` (see the file's head). A memo: it draws when the session's state changes. */
export const SubagentsBar = memo(function SubagentsBar({ session, state }: BarProps) {
	useNoteAgents(session, "main", state.subagents);
	return state.subagents.length === 0 ? null : <Bar session={session} state={state} />;
});

function Bar({ session, state }: BarProps) {
	const { subagents, model } = state;
	const panes = usePanes();
	const [open, setOpen] = useState(false);
	const counts = useCounts(subagents);
	const settled = useSettled(counts);
	// The composer's column: the popover's anchor, so it is as wide as the composer.
	const line = useRef<HTMLDivElement>(null);
	const focus = useRef<HTMLDivElement>(null);
	// A pane opened from the list: the focus is the new view's, never back on the chip (on a phone the chips hide the
	// conversation, the chip with it): set by the row's press, read once as the popover hands the focus back.
	const toPane = useRef(false);
	const finalFocus = useCallback(() => {
		const pane = toPane.current;
		toPane.current = false;
		return !pane;
	}, []);
	const onOpen = useCallback(
		(path: string) => {
			toPane.current = true;
			setOpen(false);
			panes.open("subagent", path);
		},
		[panes],
	);
	return (
		<div className={styles.bar} data-subagents-bar="" ref={line}>
			<Popover.Root onOpenChange={setOpen} open={open}>
				<SummaryChip counts={settled} />
				<Popover.Portal>
					{/* Above the chip, never flipped over the composer: its height is the room above (the list scrolls); as far
					    from the chip as the chip is from the composer (`trayPlace`). */}
					<Popover.Positioner
						align="start"
						anchor={line}
						className={styles.trayPlace}
						collisionAvoidance={{ side: "none" }}
						side="top"
					>
						{/* The popup itself takes the focus as it opens: no row looks chosen before the reader chose one. */}
						<Popover.Popup
							className={styles.tray}
							data-subagents-list=""
							finalFocus={finalFocus}
							initialFocus={focus}
							ref={focus}
						>
							{/* The list's name alone: the chip under it says the counts, the groups say them again. */}
							<Popover.Title className={styles.trayTitle}>{messages.subagents}</Popover.Title>
							<AgentList model={model} onOpen={onOpen} session={session} subagents={subagents} />
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
		</div>
	);
}

/** The subagents' counts by group: one object while they stay, so the chip renders only when one changes. */
function useCounts(subagents: readonly Subagent[]): Counts {
	const { failed, running, done } = countsOf(subagents);
	return useMemo(() => ({ failed, running, done }), [failed, running, done]);
}

/**
 * How long the summary keeps a run's look after the last run ended: a subagent's report followed at once by a message
 * to it starts its next run well within it, so the mark and the words never flicker.
 */
const SETTLE_MS = 1500;

/**
 * The counts the summary shows: the current ones while any subagent runs (a start shows at once), else the last ones
 * with a run until the subagents rested for `SETTLE_MS`; the current ones at once for any other change.
 */
function useSettled(counts: Counts): Counts {
	const working = counts.running > 0;
	const [rested, setRested] = useState(counts);
	useEffect(() => {
		if (working) {
			setRested(counts);
			return;
		}
		const timer = setTimeout(() => setRested(counts), SETTLE_MS);
		return () => clearTimeout(timer);
	}, [counts, working]);
	return working || rested.running === 0 ? counts : rested;
}

/**
 * The summary chip, the list's trigger: the agents' working mark (running while any subagent runs, else still: one
 * place and size, so starting and stopping moves nothing), its title (muted at rest) and its words. No caret: the
 * list opens over the conversation from it. A memo: it renders only when a shown count changes.
 */
const SummaryChip = memo(function SummaryChip({ counts }: { readonly counts: Counts }) {
	const working = counts.running > 0;
	const words = summaryWords(counts);
	return (
		<Popover.Trigger
			render={
				<Chip.Root
					className={styles.summary}
					data-subagents-summary={working ? "running" : "resting"}
					render={<button aria-label={messages.summaryLabel(words.map(({ text }) => text))} type="button" />}
					variant="soft"
				/>
			}
		>
			<Chip.Icon>
				<WorkingMark working={working} />
			</Chip.Icon>
			<Chip.Label>
				<span className={styles.summaryTitle}>{messages.subagents}</span>
				{words.map(({ key, text }) => (
					<span className={styles.count} data-subagents-count={key} key={key}>
						{text}
					</span>
				))}
			</Chip.Label>
		</Popover.Trigger>
	);
});
