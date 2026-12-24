// A label edited in place of its row's words: pi's bookmark on an entry. Enter or leaving the field saves it, an
// empty one removes it, Escape leaves it as it was.

import { Input } from "@earendil-works/elanor-react";
import { useRef, useState } from "react";
import { isImeKey } from "../commands/key-events.ts";
import { messages } from "./messages.ts";
import styles from "./tree.module.css";

/**
 * The field of an entry's `label`; `onSave` is given the new one (`undefined` for none), `onEnd` ends the edit. Both are
 * told whether a key did it: the focus was still in the field then.
 */
export function LabelField({
	label,
	onSave,
	onEnd,
}: {
	readonly label: string | undefined;
	readonly onSave: (label: string | undefined, byKey: boolean) => void;
	readonly onEnd: (byKey: boolean) => void;
}) {
	const [value, setValue] = useState(label ?? "");
	// A key's end moves the focus on, which blurs the field while it still stands: that must not save again.
	const ended = useRef(false);
	const end = (by: "enter" | "escape" | "blur") => {
		if (ended.current) return;
		ended.current = true;
		const next = value.trim();
		if (by !== "escape" && next !== (label ?? "")) onSave(next === "" ? undefined : next, by !== "blur");
		onEnd(by !== "blur");
	};
	return (
		<Input
			aria-label={messages.labelField}
			autoFocus
			className={styles.labelField}
			data-tree-label-field=""
			onBlur={() => end("blur")}
			onClick={(event) => event.stopPropagation()}
			onFocus={(event) => event.currentTarget.select()}
			onKeyDown={(event) => {
				if (isImeKey(event.nativeEvent)) return;
				if (event.key === "Enter") {
					event.preventDefault();
					end("enter");
				} else if (event.key === "Escape") {
					event.preventDefault();
					end("escape");
				}
			}}
			onValueChange={setValue}
			placeholder={messages.labelPlaceholder}
			value={value}
		/>
	);
}
