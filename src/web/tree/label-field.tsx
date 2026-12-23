// A label edited in place of its row's words: pi's bookmark on an entry. Enter saves it, an empty one removes it,
// Escape leaves it as it was.

import { Input } from "@earendil-works/elanor-react";
import { useState } from "react";
import { isImeKey } from "../commands/key-events.ts";
import { messages } from "./messages.ts";
import styles from "./tree.module.css";

/** The field of an entry's `label`; `onSave` is given the new one (`undefined` for none), `onEnd` ends the edit. */
export function LabelField({
	label,
	onSave,
	onEnd,
}: {
	readonly label: string | undefined;
	readonly onSave: (label: string | undefined) => void;
	readonly onEnd: () => void;
}) {
	const [value, setValue] = useState(label ?? "");
	return (
		<Input
			aria-label={messages.labelField}
			autoFocus
			className={styles.labelField}
			data-tree-label-field=""
			onBlur={onEnd}
			onClick={(event) => event.stopPropagation()}
			onFocus={(event) => event.currentTarget.select()}
			onKeyDown={(event) => {
				if (isImeKey(event.nativeEvent)) return;
				if (event.key === "Enter") {
					event.preventDefault();
					const next = value.trim();
					if (next !== (label ?? "")) onSave(next === "" ? undefined : next);
					onEnd();
				} else if (event.key === "Escape") {
					event.preventDefault();
					onEnd();
				}
			}}
			onValueChange={setValue}
			placeholder={messages.labelPlaceholder}
			value={value}
		/>
	);
}
