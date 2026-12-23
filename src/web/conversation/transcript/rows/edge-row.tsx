// The list's top edge, one height in every state: where the conversation starts, or that earlier messages wait above
// the drawn ones. After Pi Roam's plugins/transcript/rows/edge-row.tsx.

import { Text } from "@earendil-works/elanor-react";
import { memo, use } from "react";
import { RowsAbove } from "../list/rows-above.ts";
import { messages } from "../messages.ts";
import styles from "./rows.module.css";

/** The top edge. */
export const EdgeRow = memo(function EdgeRow() {
	const earlier = use(RowsAbove);
	return <Text className={styles.edge}>{earlier ? messages.earlier : messages.start}</Text>;
});
