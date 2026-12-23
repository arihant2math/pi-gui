// One row of the list, drawn by its kind's component; each is memoized by the row object, so an unchanged row (the
// cache keeps it the same object) never renders again. A live row and the settled row that takes its place under the
// same key (a run's line, a compaction's marker) are the same component, so their element stays. From Pi Roam's
// plugins/transcript/rows/row-view.tsx.

import type { ReactNode } from "react";
import type { Row } from "../../model/rows.ts";
import { AnswerRow } from "./answer-row.tsx";
import { BashRow } from "./bash-row.tsx";
import { CustomRow } from "./custom-row.tsx";
import { EdgeRow } from "./edge-row.tsx";
import { FailedRow, QueuedRow, RetryRow } from "./live-rows.tsx";
import { MarkerRow } from "./marker-row.tsx";
import { NoticeRow } from "./notice-row.tsx";
import { RunRow } from "./run-row.tsx";
import { StepRow } from "./step-row.tsx";
import { ThoughtRow } from "./thought-row.tsx";
import { UserRow } from "./user-row.tsx";

/** `row`, by its kind. */
export function renderRow(row: Row): ReactNode {
	switch (row.kind) {
		case "edge":
			return <EdgeRow />;
		case "user":
			return <UserRow row={row} />;
		case "answer":
			return <AnswerRow row={row} />;
		case "run":
			return <RunRow row={row} />;
		case "thought":
			// Keyed by its first state: another detail level opens or closes the whole row.
			return <ThoughtRow key={String(row.open)} row={row} />;
		case "step":
			return <StepRow row={row} />;
		case "marker":
		case "compacting":
			return <MarkerRow row={row} />;
		case "notice":
			return <NoticeRow row={row} />;
		case "custom":
			return <CustomRow row={row} />;
		case "bash":
			return <BashRow row={row} />;
		case "failed":
			return <FailedRow row={row} />;
		case "retry":
			return <RetryRow row={row} />;
		case "queued":
			return <QueuedRow row={row} />;
	}
}
