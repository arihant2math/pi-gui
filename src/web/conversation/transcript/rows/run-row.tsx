// A run of the agent's work between two texts as one line, on Elanor's Ticker: while the agent works each step rolls
// in as it happens, the newest in the present tense, the newest thought below the line; once over, a summary with its
// step count, its failures and the run's time. Calls that run at once end in any order: the line shows the newest
// still under way, with how many run when several do, never one that is over while another goes on. The words are the tool cards': the transcript knows no tool by name.
// A press shows the run in the Steps pane. From Pi Roam's plugins/transcript/rows/activity-row.tsx.

import { BuildIcon } from "@earendil-works/elanor-icons-react/build";
import { ChevronRightIcon } from "@earendil-works/elanor-icons-react/chevron-right";
import { Ticker } from "@earendil-works/elanor-react";
import { memo, type ReactElement, type ReactNode, useEffect, useRef, useState } from "react";
import { useConversationPlace } from "../../conversation-place.ts";
import type { Call, RowOf, Step } from "../../model/rows.ts";
import { useOpenSteps } from "../../steps/open-steps.ts";
import { useRunShown } from "../../steps/shown.ts";
import { isGoing } from "../../tools/call-text.ts";
import { CallIcon, CallWords, Comma, NoteIcon, ThoughtIcon } from "../../tools/call-words.tsx";
import type { CallPlace } from "../../tools/card.ts";
import { callFailure, callLabel, runSummary } from "../../tools/words.ts";
import { messages } from "../messages.ts";
import { useReveals } from "../transcript-context.ts";
import { WorkingMark } from "../working-mark.tsx";
import { WrittenIn } from "../written-in.tsx";
import styles from "./rows.module.css";

/** A run's line (see the file's head). */
export const RunRow = memo(function RunRow({ row }: { readonly row: RowOf<"run"> }) {
	const { session, conversation, cwd } = useConversationPlace();
	const reveals = useReveals();
	const openSteps = useOpenSteps(session, conversation);
	const { steps, going, id } = row;
	// Whether this element saw its run going on: only then are its new steps and its end happening before the reader.
	// State set during render, React's way.
	const [watched, setWatched] = useState(false);
	if (going && !watched) setWatched(true);
	const open = useRunShown(session, conversation, id);
	const underWay = going ? steps.filter((step) => step.kind === "call" && isGoing(step)) : NONE;
	// The line shows its last item: the steps under way stand after those that are over.
	const ordered = underWay.length === 0 ? steps : [...steps.filter((step) => !underWay.includes(step)), ...underWay];
	const items = ordered.map((step) =>
		step.kind === "call" ? (
			callItem(step, session, cwd, underWay.length > 1 && step === underWay.at(-1) ? underWay.length : undefined)
		) : (
			<Ticker.Item key={step.id} value={step.id}>
				{step.kind === "thought" ? <ThoughtIcon /> : <NoteIcon />}
				{step.kind === "note"
					? messages.noted
					: (row.thoughtWords ?? (step.writing ? messages.thinking : messages.thought))}
			</Ticker.Item>
		),
	);
	if (going && items.length === 0) {
		items.push(
			<Ticker.Item key="waiting" value="waiting">
				<BuildIcon />
				{row.waitingWords ?? messages.working}
			</Ticker.Item>,
		);
	}
	if (!going) {
		const failed = steps.filter((step) => step.kind === "call" && step.status === "failed").length;
		items.push(
			<Ticker.Item key="done" value="done">
				{/* A run of nothing but thinking is summed up in the words its thoughts go by. */}
				{(steps.every((step) => step.kind === "thought") ? row.thoughtWords : undefined) ?? runSummary(steps)}
				<Extra>{messages.steps(steps.length)}</Extra>
				{failed === 0 ? null : <Extra negative>{messages.failures(failed)}</Extra>}
			</Ticker.Item>,
		);
	}
	const thought = going ? steps.findLast((step) => step.kind === "thought") : undefined;
	// A line before any step has nothing to show.
	const press = id === undefined ? undefined : () => openSteps(id);
	return (
		<Ticker.Root active={going} live={watched}>
			<Ticker.Line
				className={styles.line}
				data-transcript-run=""
				render={
					press === undefined
						? undefined
						: (line) => <button {...line} type="button" aria-expanded={open} onClick={press} />
				}
			>
				{going ? (
					<span className={styles.working}>
						<WorkingMark working />
					</span>
				) : null}
				<Ticker.Viewport>{items}</Ticker.Viewport>
				<Ticker.End aria-hidden>
					<RunTime from={row.from} to={row.to} going={going} watched={watched} />
					{press === undefined ? null : <ChevronRightIcon />}
				</Ticker.End>
			</Ticker.Line>
			{thought === undefined ? null : (
				<Ticker.Detail>
					{/* Its room only grows while the run goes on: a shorter thought after a longer one moves nothing below. */}
					<div ref={onlyGrows}>
						{/* Keyed by the thought: a new one is written in from its first letter. */}
						<WrittenIn key={thought.id} reveal={reveals.of(thought.id)} complete={!thought.writing}>
							{thoughtWords(thought.text)}
						</WrittenIn>
					</div>
				</Ticker.Detail>
			)}
		</Ticker.Root>
	);
});

/** A quiet extra after a run's summary; a screen reader reads a comma where the eye sees a dot. */
export function Extra({ children, negative }: { readonly children: ReactNode; readonly negative?: boolean }) {
	return (
		<span className={styles.extra} data-semantic={negative ? "negative" : undefined}>
			<Comma />
			{children}
		</span>
	);
}

const NONE: readonly Step[] = [];

/** A call's item: its words in its state; `running` when several calls run at once. */
function callItem(call: Call, session: string, cwd: string, running: number | undefined): ReactElement {
	return (
		<Ticker.Item key={call.id} value={call.id} semantic={call.status === "failed" ? "negative" : "neutral"}>
			<CallLineWords call={call} session={session} cwd={cwd} />
			{running === undefined ? null : <Extra>{messages.runningAtOnce(running)}</Extra>}
		</Ticker.Item>
	);
}

/** A call's icon and words, drawn again only when the call changes: its item rolls, it does not. */
export const CallLineWords = memo(function CallLineWords(props: {
	readonly call: Call;
	readonly session: string;
	readonly cwd: string;
}) {
	const place: CallPlace = { session: props.session, cwd: props.cwd };
	const label = callLabel(props.call, place);
	const failure = callFailure(props.call);
	return (
		<>
			<CallIcon kind={label.kind} />
			<CallWords label={label} />
			{failure === undefined ? null : <Extra negative>{failure}</Extra>}
		</>
	);
});

/**
 * A thought's words as the line shows them below it: plain, each line's Markdown markers taken out, blank lines gone
 * (below a line this quiet they leave gaps), single line breaks kept.
 */
export function thoughtWords(thinking: string): string {
	return thinking
		.split("\n")
		.map((line) =>
			line
				.replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+)/, "")
				.replace(/\*\*|__|~~|`+/g, "")
				.trim(),
		)
		.filter((line) => line !== "")
		.join("\n");
}

/**
 * The run's time: counting while it goes on (written into the element each second: no render), its total after. From
 * its start (`from`, else when the line came) to `to`. A run that ends with a thought gets its `to` only with the
 * answer's end: until then it stands at the time this line saw it over, and one that counted (`watched`) stays there.
 */
function RunTime({
	from,
	to,
	going,
	watched,
}: {
	readonly from: number | undefined;
	readonly to: number | undefined;
	readonly going: boolean;
	readonly watched: boolean;
}) {
	const element = useRef<HTMLSpanElement>(null);
	const [came] = useState(() => Date.now());
	const [seenOver, setSeenOver] = useState<number>();
	if (going && seenOver !== undefined) setSeenOver(undefined);
	if (!going && to === undefined && seenOver === undefined) setSeenOver(Date.now());
	const start = from ?? came;
	const end = watched ? (seenOver ?? to) : (to ?? seenOver);
	useEffect(() => {
		if (!going) return;
		const write = () => {
			if (element.current !== null) element.current.textContent = messages.elapsed(seconds(Date.now() - start));
		};
		write();
		const timer = setInterval(write, 1000);
		return () => clearInterval(timer);
	}, [start, going]);
	return <span ref={element}>{going || end === undefined ? null : messages.elapsed(seconds(end - start))}</span>;
}

/** Whole seconds in `ms`, never below 0 (the host's clock and the page's may differ). */
function seconds(ms: number): number {
	return Math.max(0, Math.floor(ms / 1000));
}

/** The lines Elanor's `Ticker.Detail` shows before it scrolls. */
const DETAIL_LINES = 5;

/**
 * Keeps `element` at least as tall as it has been since it mounted (a running line's thought): a thought shorter than
 * the one before keeps the room, so the rows below stay. Never more room than the thought's frame shows.
 */
function onlyGrows(element: HTMLDivElement): () => void {
	let most = 0;
	const observer = new ResizeObserver(([entry]) => {
		const height = entry!.borderBoxSize[0]!.blockSize;
		if (height <= most) return;
		most = height;
		element.style.minBlockSize = `min(${height}px, ${DETAIL_LINES}lh)`;
	});
	observer.observe(element);
	return () => observer.disconnect();
}
