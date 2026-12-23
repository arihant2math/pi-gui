// The rows a fold opens, set in from the fold's own row: a list inside the list, so it reads as the fold's and not as
// the next rows of the section. The Models section's providers and the MCP servers both fold this way.

import type { ReactNode } from "react";
import { RowList } from "../rows.tsx";
import styles from "./folded.module.css";

/** The rows under an open `FoldRow`, set in. Draw it right after the fold, inside the same `RowList`; `of` names the fold. */
export function Folded({ of, children }: { of: string; children: ReactNode }) {
	return (
		<li className={styles.folded} data-folded={of}>
			<RowList>{children}</RowList>
		</li>
	);
}
