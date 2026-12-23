// The conversation's column on the page: the transcript's own lines outside its list (loading, a failure) and its
// dock stand in it, where its rows stand, and so does the start screen's composer. From Pi Roam's
// plugins/transcript/column.tsx.

import type { ReactNode } from "react";
import styles from "./column.module.css";

/** `children` in the conversation's column, as its rows stand. */
export function InColumn({ children }: { readonly children: ReactNode }) {
	return (
		<div className={styles.host}>
			<div className={styles.column}>{children}</div>
		</div>
	);
}
