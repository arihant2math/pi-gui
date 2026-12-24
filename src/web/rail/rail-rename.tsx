// From Pi Roam (apps/roam/plugins/coding/rail-rename.tsx): the rename is a plain promise, and only the menu's
// Rename starts it (a double click opens the session, as a single one does).
//
// A session's name edited in place in its row: Enter or leaving the field saves, Escape cancels, a refusal stays
// under the field. Ended by a key, the row's link takes the focus the field held.

import { Input } from "@earendil-works/elanor-react";
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { isImeKey } from "../commands/key-events.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { errorText } from "../notices/notices.ts";
import { messages } from "./messages.ts";
import styles from "./rail.module.css";
import { linksAround, passFocus } from "./rail-focus.ts";

/** The field in the link's place: `name` is what the edit starts with, `rename` saves, `onEnd` leaves the edit. */
export function RenameField({
	name,
	rename,
	onEnd,
}: {
	name: string;
	rename: (name: string) => Promise<void>;
	onEnd: () => void;
}) {
	const [draft, setDraft] = useState(name);
	const [refused, setRefused] = useState<string>();
	const [pending, setPending] = useState(false);
	const errorId = useId();
	const field = useRef<HTMLInputElement>(null);
	// Whether a key ended the edit with the focus still in the field.
	const toRow = useRef(false);
	useLayoutEffect(() => {
		field.current?.focus();
		field.current?.select();
		const link = field.current?.closest("[data-rail-row]")?.querySelector<HTMLElement>("a[href]");
		return () => {
			if (!toRow.current) return;
			// The link shows again once the field is gone, unless the row went too: the edit alone may have held it.
			const links = [link, ...linksAround(link?.closest("[data-rail-row]"))];
			passFocus(() => links);
		};
	}, []);
	// Enter and the following blur can run in the same turn, before pending renders. Only a refusal reopens the edit.
	const ending = useRef(false);
	const save = async (by: "enter" | "blur") => {
		if (ending.current || (by === "blur" && refused !== undefined)) return;
		ending.current = true;
		const next = draft.trim();
		if (next !== "" && next !== name.trim()) {
			setPending(true);
			try {
				await rename(next);
			} catch (error) {
				ending.current = false;
				setPending(false);
				setRefused(messages.renameFailed(errorText(error)));
				return;
			}
		}
		toRow.current = by === "enter" && document.activeElement === field.current;
		onEnd();
	};
	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		// WebKit can end composition before delivering its confirming key (229).
		if (event.defaultPrevented || isImeKey(event.nativeEvent)) return;
		if (event.key === "Enter") {
			event.preventDefault();
			void save("enter");
		} else if (event.key === "Escape" && !ending.current) {
			// The edit goes first; another Escape closes the drawer the row is in on a phone.
			event.preventDefault();
			event.stopPropagation();
			ending.current = true;
			toRow.current = true;
			onEnd();
		}
	};
	return (
		<div className={styles.rename}>
			<Input
				aria-describedby={refused === undefined ? undefined : errorId}
				aria-invalid={refused !== undefined}
				aria-label={messages.rename}
				autoComplete="off"
				className={styles.renameField}
				data-rail-rename=""
				onBlur={() => void save("blur")}
				onKeyDown={onKeyDown}
				onValueChange={(value) => {
					setDraft(value);
					setRefused(undefined);
				}}
				readOnly={pending}
				ref={field}
				value={draft}
			/>
			{refused === undefined ? null : (
				<div id={errorId}>
					<ErrorLine text={refused} />
				</div>
			)}
		</div>
	);
}
