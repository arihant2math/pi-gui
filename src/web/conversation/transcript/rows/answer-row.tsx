// The agent's answer: Elanor's Markdown in an article of its own, never a `Message` (a Message is what was said to
// the model). The answer being written is the same row, keyed as its entry will be, so its elements stay when it
// ends. Under a finished answer its foot: Copy, then the time; then what its turn's calls left to open again
// (`turn-results.tsx`). From Pi Roam's plugins/transcript/rows/answer-row.tsx and answer-foot.tsx, without Quote and
// the read mark.

import { CopyButton, TextReveal, Tooltip } from "@earendil-works/elanor-react";
import { memo, type ReactElement, useState } from "react";
import { keepFocus } from "../../../kit/keep-focus.ts";
import { useNarrowViewport } from "../../../kit/viewport.ts";
import type { RowOf } from "../../model/rows.ts";
import { AnswerMarkdown } from "../answer-markdown.tsx";
import { messageTime } from "../message-time.ts";
import { messages } from "../messages.ts";
import { useReveals } from "../transcript-context.ts";
import { WrittenIn } from "../written-in.tsx";
import styles from "./rows.module.css";
import { TurnResults } from "./turn-results.tsx";

/**
 * An answer, written in while it arrives before the reader (one there as the transcript opened shows as it is), and,
 * when `final`, its foot once its last letter shows.
 */
export const AnswerRow = memo(function AnswerRow({ row }: { readonly row: RowOf<"answer"> }) {
	const reveals = useReveals();
	const [reveal] = useState(() => (row.writing ? reveals.of(row.key) : reveals.kept(row.key)));
	// What follows the text waits for its last letter.
	const revealing = TextReveal.useRevealing(reveal?.handle ?? reveals.whole);
	const markdown = <AnswerMarkdown text={row.text} writing={row.writing} />;
	return (
		<article className={styles.answer} data-transcript-answer={row.final ? "final" : "note"}>
			{reveal === undefined ? (
				markdown
			) : (
				<WrittenIn reveal={reveal} complete={!row.writing}>
					{markdown}
				</WrittenIn>
			)}
			{row.final && !revealing ? <Foot arrived={reveal !== undefined} at={row.at} text={row.text} /> : null}
			{row.final && !revealing ? <TurnResults calls={row.calls} /> : null}
		</article>
	);
});

/** The row under a finished answer: Copy, small and dimmed until used, and the time right after it. */
function Foot({ text, at, arrived }: { readonly text: string; readonly at: number; readonly arrived: boolean }) {
	const time = messageTime(at);
	return (
		<div className={styles.answerFoot} data-arrived={arrived ? "" : undefined}>
			<div className={styles.answerActions}>
				<ActionTip label={messages.copyAnswer}>
					{/* A press leaves the focus where it is (the composer: on a phone the keyboard stays up). */}
					<CopyButton
						value={text}
						aria-label={messages.copyAnswer}
						copiedLabel={messages.copied}
						onPointerDown={keepFocus}
						onMouseDown={keepFocus}
					/>
				</ActionTip>
			</div>
			{time === undefined ? null : (
				<time className={styles.answerTime} dateTime={time.dateTime}>
					{time.label}
				</time>
			)}
		</div>
	);
}

/** An action under an answer or a message with `label` as its tooltip on a desktop; none on a phone, where no pointer rests. */
export function ActionTip({ label, children }: { readonly label: string; readonly children: ReactElement }) {
	const narrow = useNarrowViewport();
	return (
		<Tooltip.Root disabled={narrow}>
			<Tooltip.Trigger render={children} />
			<Tooltip.Portal>
				<Tooltip.Positioner>
					<Tooltip.Popup>{label}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
