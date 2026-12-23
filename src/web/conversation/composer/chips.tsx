// The chip in the composer's text: a long paste, shown short and sent as its whole text in place. After Pi Roam's
// plugins/transcript/chips.tsx (its paste chip; pi has no mentions, and pictures stand beside the text). The
// callbacks are module-level: the prompt renders every chip again when one changes identity.

import { DescriptionIcon } from "@earendil-works/elanor-icons-react/description";
import { Chip, Composer, type ComposerValue } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { notify } from "../../notices/notices.ts";
import { messages } from "./messages.ts";

/** A long pasted text, sent as `text`; `label` says how long it is. */
export interface PasteChip {
	readonly kind: "paste";
	readonly id: string;
	readonly label: string;
	readonly text: string;
}

/** A message as the composer holds it (Elanor's `ComposerValue`): words and paste chips in order. */
export type Message = ComposerValue<PasteChip>;

/** pi's own limits: a paste longer than either becomes a chip. */
const MAX_PASTED = { lines: 10, characters: 1000 } as const;

/** A longer paste is more than a model reads at once, and the field slows down under it: it stays out. */
const MAX_PASTE = 1_000_000;

/** The message as text: what is sent and what is copied; a paste is its whole text. */
export function toText(value: Message): string {
	return Composer.valueToText(value, (chip) => chip.text);
}

/**
 * What a pasted `text` goes in as: a chip when it is long, else itself, and nothing but a notice when it is too long
 * for a message. Elanor does not call it for Cmd/Ctrl+Shift+V, which pastes the text as text, and Undo after a chip
 * gives the text as text.
 */
export function pastedValue(text: string): Message {
	if (text.length > MAX_PASTE) {
		notify("warning", messages.pasteTooLong);
		return [];
	}
	const lines = text.split("\n").length;
	if (lines <= MAX_PASTED.lines && text.length <= MAX_PASTED.characters) return [text];
	const label = lines > MAX_PASTED.lines ? messages.pastedLines(lines) : messages.pastedCharacters(text.length);
	// The editor's id of the chip: a key within the draft, never sent.
	return [{ kind: "paste", id: crypto.randomUUID(), label, text }];
}

/** A paste chip in the text. */
export function renderChip(chip: PasteChip): ReactNode {
	return (
		<Chip.Root data-chip-kind={chip.kind} density="compact" variant="soft">
			<Chip.Icon>
				<DescriptionIcon />
			</Chip.Icon>
			<Chip.Label>{chip.label}</Chip.Label>
		</Chip.Root>
	);
}

/** Whether a stored segment is a paste chip. Read from storage, so checked. */
export function isPasteChip(raw: unknown): raw is PasteChip {
	if (typeof raw !== "object" || raw === null) return false;
	const chip = raw as Record<string, unknown>;
	return (
		chip.kind === "paste" &&
		typeof chip.id === "string" &&
		typeof chip.label === "string" &&
		typeof chip.text === "string"
	);
}
