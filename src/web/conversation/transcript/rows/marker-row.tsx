// A marker between messages (Elanor's `Marker`): the context compacted, a branch summarized, the model or the thinking
// level changed, a run stopped; and the live one of a compaction going on, with its Cancel. A settled compaction's or
// branch's marker is a button that opens its summary below. After Pi Roam's plugins/transcript/rows/marker-row.tsx.

import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { CompressIcon } from "@earendil-works/elanor-icons-react/compress";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { NeurologyIcon } from "@earendil-works/elanor-icons-react/neurology";
import { StopCircleIcon } from "@earendil-works/elanor-icons-react/stop-circle";
import { SwapHorizIcon } from "@earendil-works/elanor-icons-react/swap-horiz";
import { Collapsible, Marker } from "@earendil-works/elanor-react";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { memo, useState } from "react";
import { ErrorLine } from "../../../kit/error-line.tsx";
import { useModelName } from "../../../models/model-name.ts";
import { useServer } from "../../../transport/server.ts";
import { messages as composerMessages } from "../../composer/messages.ts";
import { useConversationPlace } from "../../conversation-place.ts";
import type { Compacting, Marker as Marks, RowOf } from "../../model/rows.ts";
import { AnswerMarkdown } from "../answer-markdown.tsx";
import { messages } from "../messages.ts";
import styles from "./rows.module.css";

/**
 * A live or settled marker. A compaction's two are one element (their rows share a key), so the marker says its end
 * where it said its start.
 */
export const MarkerRow = memo(function MarkerRow({ row }: { readonly row: RowOf<"marker" | "compacting"> }) {
	if (row.kind === "compacting") {
		return (
			<Collapsible.Root>
				<Marker.Root className={styles.marker} active>
					<Marker.Label>
						{row.what === "branch" ? <CallSplitIcon /> : <CompressIcon />}
						{COMPACTING[row.what]}
					</Marker.Label>
					<Cancel what={row.what} />
				</Marker.Root>
			</Collapsible.Root>
		);
	}
	const { marker } = row;
	if (marker.type === "compacted" || marker.type === "branch") return <SummaryMarker marker={marker} />;
	return (
		<Marker.Root className={styles.marker} placement="start">
			<Marker.Label>
				{marker.type === "stopped" ? (
					<>
						<StopCircleIcon />
						{messages.stopped}
					</>
				) : marker.type === "uncompacted" ? (
					<>
						<CompressIcon />
						{marker.auto ? messages.autoCompactionCancelled : messages.compactionCancelled}
					</>
				) : marker.type === "model" ? (
					<>
						<SwapHorizIcon />
						{messages.switchedTo} <ModelName id={marker.modelId} provider={marker.provider} />
					</>
				) : (
					<>
						<NeurologyIcon />
						{messages.thinkingLevel(composerMessages.level(marker.level as ThinkingLevel) ?? marker.level)}
					</>
				)}
			</Marker.Label>
		</Marker.Root>
	);
});

/** The model a marker names, as the composer's picker names it. */
function ModelName({ provider, id }: { readonly provider: string; readonly id: string }) {
	return <bdi>{useModelName(provider, id)}</bdi>;
}

/** What a live marker says: pi's words for each reason it compacts, and for a branch's summary. */
const COMPACTING: Record<Compacting, string> = {
	manual: messages.compacting,
	threshold: messages.autoCompacting,
	overflow: messages.overflowCompacting,
	branch: messages.summarizingBranch,
};

/** A compaction's or a branch summary's marker: its words a button, its summary below while open. */
function SummaryMarker({ marker }: { readonly marker: Extract<Marks, { type: "compacted" | "branch" }> }) {
	const compacted = marker.type === "compacted";
	return (
		<Collapsible.Root>
			<Marker.Root className={styles.marker}>
				<Marker.Label
					render={
						<Collapsible.Trigger
							className={styles.markerPress}
							aria-label={compacted ? messages.compactedLabel : messages.branchSummaryLabel}
						/>
					}
				>
					{compacted ? <CompressIcon /> : <CallSplitIcon />}
					{compacted ? messages.compacted : messages.branchSummary}
					<ExpandMoreIcon className={`${styles.markerChevron} ${styles.fold}`} />
				</Marker.Label>
			</Marker.Root>
			<Collapsible.Panel>
				<div className={styles.summary}>
					<AnswerMarkdown
						text={
							compacted
								? `${messages.compactedFrom(marker.tokensBefore, marker.kept)}\n\n${summaryMarkdown(marker.summary)}`
								: summaryMarkdown(marker.summary)
						}
					/>
				</div>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}

const FILE_LISTS = /<(read-files|modified-files)>\n([\s\S]*?)\n?<\/\1>/g;

/**
 * A summary as Markdown: pi ends one with the files it read and changed between tags of its own, which become two
 * headed lists.
 */
function summaryMarkdown(summary: string): string {
	return summary.replace(FILE_LISTS, (_whole, tag: string, files: string) => {
		const heading = tag === "read-files" ? messages.filesRead : messages.filesChanged;
		const items = files.split("\n").filter((file) => file.trim() !== "");
		return `**${heading}**\n\n${items.map((file) => `- \`${file.trim()}\``).join("\n")}`;
	});
}

/** A running compaction's or branch summary's Cancel; a cancel that failed says so below the marker. */
function Cancel({ what }: { readonly what: Compacting }) {
	const server = useServer();
	const { session, conversation, composer } = useConversationPlace();
	const [failed, setFailed] = useState<string>();
	const cancel = () => {
		composer.current?.focus();
		const work = what === "branch" ? "branchSummary" : "compaction";
		server.call("session.abortWork", { session, conversation, what: work }).then(
			() => setFailed(undefined),
			(error: unknown) => setFailed(error instanceof Error ? error.message : String(error)),
		);
	};
	return (
		<>
			<Marker.Action
				aria-label={what === "branch" ? messages.cancelSummary : messages.cancelCompaction}
				onClick={cancel}
			>
				{messages.cancel}
			</Marker.Action>
			{failed === undefined ? null : <ErrorLine text={messages.couldntCancel(failed)} />}
		</>
	);
}
