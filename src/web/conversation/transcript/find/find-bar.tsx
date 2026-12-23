// Find in conversation's bar: the field, which of the found rows is shown of how many, Previous and Next, Close.
// Enter steps to the next found row and Shift+Enter to the previous; Escape closes.

import { ArrowDownwardIcon } from "@earendil-works/elanor-icons-react/arrow-downward";
import { ArrowUpwardIcon } from "@earendil-works/elanor-icons-react/arrow-upward";
import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { IconButton, Search } from "@earendil-works/elanor-react";
import type { KeyboardEvent, RefObject } from "react";
import { messages } from "../messages.ts";
import styles from "./find-bar.module.css";

/** What the bar shows and tells. */
export interface FindBarProps {
	field: RefObject<HTMLInputElement | null>;
	query: string;
	onQuery(query: string): void;
	/** Which found row is shown, from 1; none while none is. */
	at: number | undefined;
	/** How many rows hold what is looked for. */
	of: number;
	onStep(by: 1 | -1): void;
	onClose(): void;
}

/** The bar over a conversation's top end corner. */
export function FindBar({ field, query, onQuery, at, of, onStep, onClose }: FindBarProps) {
	const onKey = (event: KeyboardEvent) => {
		if (event.key === "Enter") onStep(event.shiftKey ? -1 : 1);
		else if (event.key === "Escape") onClose();
		else return;
		// The key is Find's: neither the composer's Send nor Stop.
		event.preventDefault();
	};
	const none = of === 0;
	return (
		// biome-ignore lint/a11y/useSemanticElements: a `search` landmark's element, `<search>`, is not in every browser yet.
		<div className={styles.bar} data-transcript-find="" role="search" onKeyDown={onKey}>
			<Search
				aria-label={messages.find}
				autoFocus
				density="compact"
				onValueChange={onQuery}
				placeholder={messages.findPlaceholder}
				ref={field}
				rootClassName={styles.search}
				value={query}
			/>
			<output className={styles.count}>
				{query.trim() === "" ? null : none ? messages.findNone : messages.findCount(at ?? 0, of)}
			</output>
			<IconButton aria-label={messages.findPrevious} disabled={none} hierarchy="tertiary" onClick={() => onStep(-1)}>
				<ArrowUpwardIcon />
			</IconButton>
			<IconButton aria-label={messages.findNext} disabled={none} hierarchy="tertiary" onClick={() => onStep(1)}>
				<ArrowDownwardIcon />
			</IconButton>
			<IconButton aria-label={messages.findClose} hierarchy="tertiary" onClick={onClose}>
				<CloseIcon />
			</IconButton>
		</div>
	);
}
