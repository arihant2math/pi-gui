// A call's words as a run's line and the Steps pane show them (Max's Ticker spec, "Label"): its kind's icon, its verb
// stressed, its object styled where it stands. From Pi Roam's plugins/transcript/call-words.tsx; the words here come
// whole in a `Label` (`callLabel`), so nothing is placed by a message. And what stays at its line's end (`StepEnd` of
// Pi Roam's call-parts.tsx).

import { AutoAwesomeIcon } from "@earendil-works/elanor-icons-react/auto-awesome";
import { BuildIcon } from "@earendil-works/elanor-icons-react/build";
import { ChatBubbleIcon } from "@earendil-works/elanor-icons-react/chat-bubble";
import { CodeIcon } from "@earendil-works/elanor-icons-react/code";
import { DraftIcon } from "@earendil-works/elanor-icons-react/draft";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { LanguageIcon } from "@earendil-works/elanor-icons-react/language";
import { SearchIcon } from "@earendil-works/elanor-icons-react/search";
import { SmartToyIcon } from "@earendil-works/elanor-icons-react/smart-toy";
import { TerminalIcon } from "@earendil-works/elanor-icons-react/terminal";
import { InlineCode } from "@earendil-works/elanor-react";
import type { ComponentType } from "react";
import type { Call } from "../model/rows.ts";
import styles from "./call-words.module.css";
import type { Label, LabelKind } from "./card.ts";
import { messages } from "./messages.ts";
import { callFailure } from "./words.ts";
// Whatever draws a call's words has the tools' cards: they register here, once.
import "./cards.ts";

/** Each label kind's icon: a terminal for a command, a magnifier for a search, a page for a read, and so on. */
const ICONS: Record<LabelKind, ComponentType> = {
	command: TerminalIcon,
	search: SearchIcon,
	read: DraftIcon,
	edit: EditIcon,
	script: CodeIcon,
	agent: SmartToyIcon,
	file: DraftIcon,
	web: LanguageIcon,
	tool: BuildIcon,
};

/** The icon of a call of `kind`. */
export function CallIcon({ kind }: { readonly kind: LabelKind }) {
	const Icon = ICONS[kind];
	return <Icon />;
}

/** A thought's icon: sparkles. */
export const ThoughtIcon = AutoAwesomeIcon;

/** A note's icon (a text calls follow, a step of its run): a speech bubble. */
export const NoteIcon = ChatBubbleIcon;

/** `label`'s words without its icon: inline, for one line that its holder cuts short. */
export function CallWords({ label }: { readonly label: Label }) {
	return (
		<>
			<span className={styles.verb}>{label.verb}</span>
			{label.object === undefined ? null : " "}
			{label.object === undefined ? null : label.code ? (
				<InlineCode variant="plain">{label.object}</InlineCode>
			) : (
				<bdi>{label.object}</bdi>
			)}
			{label.extra === undefined ? null : (
				<span className={styles.extra}>
					<span className={styles.hidden}>, </span>
					{label.extra}
				</span>
			)}
		</>
	);
}

/** A comma screen readers say before a part of a line that shows none. */
function Comma() {
	return <span className={styles.hidden}>, </span>;
}

/**
 * What stays at the end of a call's line: how it failed, in the negative colour ("exit 1"), or that it was stopped,
 * then how long it ran. Nothing for a call still under way.
 */
export function CallEnd({ call }: { readonly call: Call }) {
	const word = callFailure(call);
	const { durationMs } = call;
	return (
		<>
			{word === undefined ? null : (
				<span className={call.status === "failed" ? styles.failure : undefined}>
					<Comma />
					{word}
				</span>
			)}
			{durationMs === undefined ? null : (
				<span>
					<Comma />
					{word === undefined ? null : <span aria-hidden="true"> · </span>}
					{messages.stepTime(durationMs)}
				</span>
			)}
		</>
	);
}
