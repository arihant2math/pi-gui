// One of pi's opt-in notices, or its extra-usage warning: one quiet line where pi prints one, in the page's words.

import { Link } from "@earendil-works/elanor-react";
import { memo } from "react";
import type { Notice } from "../../model/notices.ts";
import type { RowOf } from "../../model/rows.ts";
import { messages } from "../messages.ts";
import styles from "./rows.module.css";

/** Where Anthropic shows and limits a subscription's extra usage. */
const EXTRA_USAGE = "https://claude.ai/settings/usage";

/** A notice's line. */
export const NoticeRow = memo(function NoticeRow({ row }: { readonly row: RowOf<"notice"> }) {
	const { notice } = row;
	return (
		<p className={styles.notice} data-transcript-notice={notice.type}>
			{wordsOf(notice)}
			{notice.type === "extraUsage" ? (
				<>
					{" "}
					<Link href={EXTRA_USAGE} target="_blank" rel="noreferrer">
						{messages.manageExtraUsage}
					</Link>
				</>
			) : null}
		</p>
	);
});

function wordsOf(notice: Notice): string {
	switch (notice.type) {
		case "cacheMiss":
			return messages.cacheMiss(notice.tokens, notice.cost, notice.after);
		case "cacheWarmed":
			return messages.cacheWarmed(notice.cost, notice.note);
		case "summaryCost":
			return messages.summaryCost(notice.of, notice.tokens, notice.cost);
		case "reasoningDropped":
			return messages.reasoningDropped(notice.provider, notice.what, notice.count, notice.reasons);
		case "extraUsage":
			return messages.extraUsage;
	}
}
