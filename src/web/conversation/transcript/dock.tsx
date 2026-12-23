// The conversation's dock: the area below the transcript's list that holds the composer. From Pi Roam's
// plugins/transcript/dock.tsx.

import type { ReactNode } from "react";
import { InColumn } from "./column.tsx";
import styles from "./dock.module.css";

/** `children` in the conversation's column below the list, its foot below them. */
export function TranscriptDock({ children }: { readonly children: ReactNode }) {
	return (
		<InColumn>
			<div className={styles.dock} data-main-foot="">
				{children}
			</div>
		</InColumn>
	);
}
