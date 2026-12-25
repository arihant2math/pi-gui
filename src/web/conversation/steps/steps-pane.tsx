// The Steps pane (Max's Ticker spec, "Opening the steps"): one run's thoughts and calls on a timeline, each opening to
// its tool's card's detail. It draws the run its target names among what the conversation's view shows (`shown.ts`),
// and says which while it shows, so the run's line keeps its pressed look. After Pi Roam's plugins/transcript/
// steps-view.tsx.

import { StepsIcon } from "@earendil-works/elanor-icons-react/steps";
import { EmptyState, Text } from "@earendil-works/elanor-react";
import { memo, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PaneProps, PaneView } from "../../panes/panes.ts";
import type { Call, Note, Step, Thought } from "../model/rows.ts";
import { errorText, firstLine, isGoing } from "../tools/call-text.ts";
import { CallEnd, CallIcon, CallWords, NoteIcon, ThoughtIcon } from "../tools/call-words.tsx";
import type { CallPlace } from "../tools/card.ts";
import { cardOf } from "../tools/cards.ts";
import { FallbackDetail } from "../tools/fallback-detail.tsx";
import { messages } from "../tools/messages.ts";
import { callFailure, callLabel } from "../tools/words.ts";
import { PictureViewer } from "../transcript/pictures.tsx";
import { WorkingMark } from "../transcript/working-mark.tsx";
import { publishStepsTarget, type TargetSteps, useTargetSteps } from "./shown.ts";
import styles from "./steps-pane.module.css";
import * as Timeline from "./timeline.tsx";

/** The conversation's pane views: the Steps pane. */
export const conversationPanes: PaneView[] = [
	{ kind: "steps", title: messages.steps, icon: StepsIcon, component: StepsPane, single: true },
];

/** The steps of the run `target` names, or what to press when it names none the conversation shows. */
function StepsPane({ session, target }: PaneProps) {
	const run = useTargetSteps(session, target);
	useEffect(() => {
		publishStepsTarget(session, target);
		return () => publishStepsTarget(session, undefined);
	}, [session, target]);
	if (run === undefined) {
		return (
			<EmptyState.Root className={styles.empty}>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Description className={styles.emptyWords}>{messages.stepsEmpty}</EmptyState.Description>
					</EmptyState.Copy>
				</EmptyState.Body>
			</EmptyState.Root>
		);
	}
	return (
		<PictureViewer>
			{/* One per run: another run pressed starts its opened steps over. */}
			<RunSteps key={target} session={session} run={run} />
		</PictureViewer>
	);
}

/**
 * The steps open until the person opens or closes one: the call going on (the one being written, else the first one
 * running), and every call that failed.
 */
function openSteps(steps: readonly Step[]): string[] {
	const status = (step: Step) => (step.kind === "call" ? step.status : undefined);
	const going =
		steps.findLast((step) => status(step) === "writing") ?? steps.find((step) => status(step) === "running");
	return steps.filter((step) => step === going || status(step) === "failed").map((step) => step.id);
}

/** A run's steps on the timeline; while the agent works on it, the working mark after the last. */
function RunSteps({ session, run }: { readonly session: string; readonly run: TargetSteps }) {
	const { steps, going, cwd } = run;
	const place = useMemo(() => ({ session, cwd }), [session, cwd]);
	// Never changed in place: a new array per change (the accordion takes a mutable one).
	const [chosen, setChosen] = useState<string[]>();
	const open = useMemo(() => chosen ?? openSteps(steps), [chosen, steps]);
	const root = useRef<HTMLDivElement>(null);
	useFollowEnd(root, going, steps.length);
	return (
		<div ref={root} className={styles.steps}>
			<Timeline.Root value={open} onValueChange={(value) => setChosen(value.map(String))}>
				{steps.map((step) =>
					step.kind === "call" ? (
						<CallStep key={step.id} call={step} place={place} />
					) : (
						<TextStep key={step.id} step={step} />
					),
				)}
				{going ? (
					<Timeline.Tail>
						<WorkingMark working />
					</Timeline.Tail>
				) : null}
			</Timeline.Root>
		</div>
	);
}

/**
 * Keeps the end of a run going on in sight as its steps come (`count`), while the view is at its end: a reader who
 * scrolled back stays where they are.
 */
function useFollowEnd(root: RefObject<HTMLDivElement | null>, going: boolean, count: number): void {
	const atEnd = useRef(true);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new step is a new end to show.
	useLayoutEffect(() => {
		if (going && atEnd.current) root.current?.lastElementChild?.lastElementChild?.scrollIntoView({ block: "end" });
	}, [root, going, count]);
	useEffect(() => {
		const last = root.current?.lastElementChild?.lastElementChild;
		if (!going || last === null || last === undefined) return;
		// The view is at its end while the working mark after the last step is in sight.
		const watcher = new IntersectionObserver((entries) => {
			for (const entry of entries) atEnd.current = entry.isIntersecting;
		});
		watcher.observe(last);
		return () => watcher.disconnect();
	}, [root, going]);
}

/** A call's step: its words, a second line (its card's, else why it failed), how it ended; open, its card's detail. */
const CallStep = memo(function CallStep({ call, place }: { readonly call: Call; readonly place: CallPlace }) {
	const card = cardOf(call.name);
	const label = callLabel(call, place);
	// An empty description says the card wants none, not even why the call failed (its title's end says it).
	const description = card.description?.(call, place) ?? firstLine(errorText(call) ?? "");
	const ended = callFailure(call) !== undefined || call.durationMs !== undefined;
	const Detail = card.detail ?? FallbackDetail;
	return (
		<Timeline.Item value={call.id} status={isGoing(call) ? "running" : call.status === "failed" ? "failed" : "done"}>
			<Timeline.Trigger icon={<CallIcon kind={label.kind} />} end={ended ? <CallEnd call={call} /> : undefined}>
				<Timeline.Title>
					<CallWords label={label} />
				</Timeline.Title>
				{description === undefined || description === "" ? null : (
					<Timeline.Description>{description}</Timeline.Description>
				)}
			</Timeline.Trigger>
			<Timeline.Panel>
				<Detail call={call} place={place} />
			</Timeline.Panel>
		</Timeline.Item>
	);
});

/** A thought's or a note's step: its word and its first line; open, the whole of it as written. */
const TextStep = memo(function TextStep({ step }: { readonly step: Thought | Note }) {
	const thought = step.kind === "thought";
	const writing = thought && step.writing;
	const verb = !thought ? messages.noted : writing ? messages.thinking : messages.thought;
	const first = firstWords(step.text);
	return (
		<Timeline.Item value={step.id} status={writing ? "running" : "done"}>
			<Timeline.Trigger icon={thought ? <ThoughtIcon /> : <NoteIcon />}>
				<Timeline.Title>
					<CallWords label={{ kind: "tool", verb }} />
				</Timeline.Title>
				{first === undefined ? null : <Timeline.Description>{first}</Timeline.Description>}
			</Timeline.Trigger>
			<Timeline.Panel>
				<Text className={styles.thought}>{step.text.trim()}</Text>
			</Timeline.Panel>
		</Timeline.Item>
	);
});

/** A text's first line as plain words: without a heading's or a bold's marks, which thoughts often open with. */
function firstWords(text: string): string | undefined {
	return firstLine(text)
		?.replace(/^#+\s*/, "")
		.replaceAll("**", "");
}
