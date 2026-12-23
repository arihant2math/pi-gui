// After the search row of Pi Roam's keys editor (apps/roam/plugins/commands/keys-editor.tsx, `SearchRow`): one press
// is the key searched, with no second step and no key typed by name.
//
// The search above the list of keys: by a command's title or, switched over by the button beside the field, by a key
// pressed in the field. A press it takes is the field's alone (no command runs on it); Tab moves the focus as always,
// and Escape goes back to searching by title.

import { KeyboardIcon } from "@earendil-works/elanor-icons-react/keyboard";
import { IconButton } from "@earendil-works/elanor-react";
import { type KeyboardEvent, useRef } from "react";
import { isImeKey, isModifierKey, keyLabel, pressedOf, pressedStep } from "../../commands/key-events.ts";
import { SearchField } from "../rows.tsx";
import type { KeySearch } from "./key-rows.ts";
import styles from "./keys.module.css";
import { messages } from "./messages.ts";

/** A search showing everything, by title. */
export const NO_SEARCH: KeySearch = { kind: "text", text: "" };

const NO_PRESS: KeySearch = { kind: "press", pressed: undefined };

/** The search field and its switch to searching by a key; keys read as this device (`apple`) writes them. */
export function KeySearchField({
	search,
	onSearch,
	apple,
}: {
	search: KeySearch;
	onSearch: (search: KeySearch) => void;
	apple: boolean;
}) {
	const field = useRef<HTMLDivElement>(null);
	const byKey = search.kind === "press";
	const record = (event: KeyboardEvent) => {
		const native = event.nativeEvent;
		if (isImeKey(native) || isModifierKey(native.key) || native.key === "Tab") return;
		event.preventDefault();
		event.stopPropagation();
		const held = native.metaKey || native.ctrlKey || native.altKey || native.shiftKey;
		onSearch(native.key === "Escape" && !held ? NO_SEARCH : { kind: "press", pressed: pressedOf(native) });
	};
	return (
		<div className={styles.search}>
			<div className={styles.field} onKeyDownCapture={byKey ? record : undefined} ref={field}>
				<SearchField
					// Its × clears a key pressed; nothing else is typed while keys are recorded.
					onChange={(text) => onSearch(byKey ? NO_PRESS : { kind: "text", text })}
					placeholder={byKey ? messages.pressKey : messages.search}
					value={
						search.kind === "text"
							? search.text
							: search.pressed === undefined
								? ""
								: keyLabel([pressedStep(search.pressed, apple)], apple)
					}
				/>
			</div>
			<IconButton
				aria-label={messages.searchByKey}
				aria-pressed={byKey}
				className={styles.touch}
				density="default"
				onClick={() => {
					onSearch(byKey ? NO_SEARCH : NO_PRESS);
					field.current?.querySelector("input")?.focus();
				}}
			>
				<KeyboardIcon />
			</IconButton>
		</div>
	);
}
