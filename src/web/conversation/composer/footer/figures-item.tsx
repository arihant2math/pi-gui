// From Pi Roam's plugins/transcript/figures.tsx, over pi's own measures (`figures-model.ts`).
//
// The figures below the composer: how full the context is, the newest request's cache hit rate, the session's cost.
// All from committed state: they render once per commit, never per streamed token. The context's tokens are "?" right
// after a compaction, until the next answer measures them. A narrow composer (a phone's) drops the context's size, so
// the model picker beside them keeps room.

import { Meter, Skeleton } from "@earendil-works/elanor-react";
import { memo, type ReactNode, useMemo } from "react";
import { Popover } from "../../../kit/overlays.ts";
import { defineFooterItem, type FooterItemProps } from "../footer-items.ts";
import { messages } from "../messages.ts";
import styles from "./figures.module.css";
import {
	type ContextFigure,
	type Cost,
	cacheHitRate,
	type Figures,
	figuresOf,
	promptOf,
	type Usage,
} from "./figures-model.ts";

function FiguresItem({ state }: FooterItemProps) {
	const { entries, leafId, session } = state;
	const { stats } = session;
	const figures = useMemo(() => figuresOf({ entries, leafId, session: { stats } }), [entries, leafId, stats]);
	// Before the session's host is up, nothing has measured its context.
	return <ConversationFigures auto={session.autoCompaction} figures={figures} loading={!state.live} />;
}

/** The three figures; `loading`: the context isn't measured yet; `auto`: pi compacts the context by itself. */
const ConversationFigures = memo(function ConversationFigures({
	figures,
	loading,
	auto,
}: {
	figures: Figures;
	loading: boolean;
	auto: boolean;
}) {
	const { context, last, spent, compactions } = figures;
	const rate = last === undefined ? undefined : cacheHitRate(last);
	const semantic = context?.semantic ?? "neutral";
	return (
		<div className={styles.figures} data-composer-figures="">
			<Figure
				detail={<ContextDetail auto={auto} compactions={compactions} context={context} />}
				kind="context"
				name={
					context === undefined
						? messages.contextName
						: context.used === undefined
							? messages.contextUnknownName(context.size)
							: messages.contextFigureName(context.used, context.size)
				}
			>
				{/*
				 * Near the window's end, where compaction comes: a warning above 70%, negative above 90%. Hidden from
				 * assistive technology: the trigger's name says the value (else Elanor asks for an `aria-label` here).
				 */}
				<Meter.Root
					aria-hidden
					className={styles.meter}
					render={<span />}
					semantic={semantic}
					value={(context?.share ?? 0) * 100}
				>
					<Meter.Track className={styles.track} render={<span />}>
						<Meter.Indicator className={semantic === "neutral" ? styles.neutral : undefined} render={<span />} />
					</Meter.Track>
				</Meter.Root>
				<Shown loading={loading && context === undefined} sample={<ContextSample />}>
					{context === undefined ? (
						messages.noFigure
					) : (
						<>
							{context.used === undefined ? messages.unknownFigure : messages.tokenCount(context.used)}
							<span data-figure-size="">{messages.contextSize(context.size)}</span>
						</>
					)}
				</Shown>
			</Figure>
			<Figure detail={<CacheDetail last={last} />} kind="cache" name={messages.cacheFigureName(rate)}>
				<span data-figure-value="">{messages.cacheFigure(rate)}</span>
			</Figure>
			<Figure
				detail={<CostDetail last={last} spent={spent} />}
				kind="cost"
				name={messages.costFigureName(spent.total)}
			>
				<span data-figure-value="">{messages.costFigure(spent.total)}</span>
			</Figure>
		</div>
	);
});

/** About what the context's figure usually says, its size apart as in the figure itself: a narrow composer drops it. */
function ContextSample() {
	return (
		<>
			0.0K<span data-figure-size="">/000K</span>
		</>
	);
}

/** A figure's text, or a skeleton about as wide as the figure usually is while it loads. */
function Shown({ loading, sample, children }: { loading: boolean; sample: ReactNode; children: ReactNode }) {
	return loading ? (
		<Skeleton data-figure-loading="" loading>
			{sample}
		</Skeleton>
	) : (
		<span data-figure-value="">{children}</span>
	);
}

/**
 * One figure: a quiet control named `name` for assistive technology (what it is and says) that opens a popover above
 * it with `detail`. The popover closes on Back and Forward, as the page's menus do.
 */
function Figure({
	kind,
	name,
	detail,
	children,
}: {
	kind: "context" | "cache" | "cost";
	name: string;
	detail: ReactNode;
	children: ReactNode;
}) {
	return (
		<Popover.Root>
			<Popover.Trigger aria-label={name} className={styles.figure} data-figure={kind}>
				{children}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="end" side="top" sideOffset={4}>
					<Popover.Popup data-figure-detail={kind}>{detail}</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** A part of a figure in detail: its key (its colour, `figures.module.css`), its name, its amount and that as shown. */
type Part = { readonly key: PartKey; readonly label: string; readonly value: number; readonly shown: string };

/** The parts' keys: the context used; the prompt from the cache, written to it and not cached; the output. */
type PartKey = "used" | "read" | "written" | "input" | "output";

/**
 * The context in detail: the part used and the room left of the model's window, how often it was compacted, and
 * whether pi compacts it itself.
 */
function ContextDetail({
	context,
	auto,
	compactions,
}: {
	context: ContextFigure | undefined;
	auto: boolean;
	compactions: number;
}) {
	// Without a model there is no window; right after a compaction its tokens aren't known.
	const unknown = context === undefined ? messages.noFigure : messages.unknownFigure;
	return (
		<Section
			figure={context?.share === undefined ? unknown : messages.contextShare(context.share)}
			foot={
				<>
					<Foot label={messages.contextFree}>
						{context?.used === undefined
							? unknown
							: messages.tokenCount(Math.max(context.size - context.used, 0))}
						{context === undefined ? null : (
							<span className={styles.of}> {messages.contextOf(context.size)}</span>
						)}
					</Foot>
					{compactions === 0 ? null : (
						<Foot label={messages.contextCompacted}>
							<span data-figure-compactions="">{messages.times(compactions)}</span>
						</Foot>
					)}
				</>
			}
			note={auto ? messages.compactsAutomatically : undefined}
			parts={[
				{
					key: "used",
					label: messages.contextUsed,
					value: context?.used ?? 0,
					shown: context?.used === undefined ? unknown : messages.tokenCount(context.used),
				},
			]}
			title={<Popover.Title>{messages.contextName}</Popover.Title>}
			whole={context?.size ?? 0}
		/>
	);
}

/** The cache in detail: the newest request's prompt by where it came from (`last`). */
function CacheDetail({ last }: { last: Usage | undefined }) {
	const rate = last === undefined ? undefined : cacheHitRate(last);
	const part = (key: PartKey, label: string, value: number): Part => ({
		key,
		label,
		value,
		shown: messages.tokenCount(value),
	});
	return (
		<Section
			figure={rate === undefined ? messages.noFigure : messages.share(rate)}
			foot={null}
			parts={[
				part("read", messages.cacheRead, last?.cacheRead ?? 0),
				part("written", messages.cacheWritten, last?.cacheWrite ?? 0),
				part("input", messages.cacheMissed, last?.input ?? 0),
			]}
			title={<Popover.Title>{messages.cacheTitle}</Popover.Title>}
			whole={last === undefined ? 0 : promptOf(last)}
		/>
	);
}

/** The cost in detail: the session's by kind (`spent`), the last answer's (`last`). */
function CostDetail({ last, spent }: { last: Usage | undefined; spent: Cost }) {
	const part = (key: PartKey, label: string, value: number): Part => ({
		key,
		label,
		value,
		shown: messages.money(value),
	});
	return (
		<Section
			figure={messages.money(spent.total)}
			foot={
				<Foot label={messages.costLast}>
					{last === undefined ? messages.noFigure : messages.money(last.cost.total)}
				</Foot>
			}
			parts={[
				part("input", messages.costInput, spent.input),
				part("output", messages.costOutput, spent.output),
				part("read", messages.costCacheRead, spent.cacheRead),
				part("written", messages.costCacheWrite, spent.cacheWrite),
			]}
			title={<Popover.Title>{messages.costTitle}</Popover.Title>}
			whole={spent.total}
		/>
	);
}

/**
 * A figure in detail: its `title` (a heading) and headline `figure`, a bar of its parts (of `whole`), a row per part,
 * `foot` last, then a sentence about it (`note`).
 */
function Section({
	title,
	figure,
	parts,
	whole,
	foot,
	note,
}: {
	title: ReactNode;
	figure: string;
	parts: readonly Part[];
	whole: number;
	foot: ReactNode;
	note?: string | undefined;
}) {
	return (
		<section className={styles.section}>
			<header className={styles.head}>
				{title}
				<span className={styles.headline} data-figure-headline="">
					{figure}
				</span>
			</header>
			<span aria-hidden className={styles.bar}>
				{whole > 0
					? parts.map((part) =>
							part.value > 0 ? (
								<span data-part={part.key} key={part.key} style={{ flexGrow: part.value / whole }} />
							) : null,
						)
					: null}
			</span>
			<dl className={styles.rows}>
				{parts.map((part) => (
					<div data-part={part.key} key={part.key}>
						<dt>{part.label}</dt>
						<dd>{part.shown}</dd>
					</div>
				))}
				{foot}
			</dl>
			{note === undefined ? null : <p className={styles.note}>{note}</p>}
		</section>
	);
}

/** A row about the whole, after the parts' rows, without a colour. */
function Foot({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div>
			<dt>{label}</dt>
			<dd>{children}</dd>
		</div>
	);
}

defineFooterItem({ id: "figures", side: "end", order: 90, component: FiguresItem });
