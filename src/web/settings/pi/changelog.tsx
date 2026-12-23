// "What's new": pi's changelog in a sheet, opened from the General section, by its command (pi's `/changelog`) and,
// after an update, by itself. pi keeps the last version whose notes it showed in its settings, shared with the terminal:
// when the pi this app runs is newer than that, the new notes show once (as one line, a notice, where "Collapse
// changelog" is on) and the version is saved, as pi does. A first run saves the version and shows nothing.

import { Markdown, type MarkdownComponents, type MarkdownHeadingProps } from "@earendil-works/elanor-markdown/react";
import { Heading } from "@earendil-works/elanor-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { defineCommand, useCommand } from "../../commands/commands.ts";
import { notify } from "../../notices/notices.ts";
import { askInfo } from "../../stores/info.ts";
import { useServer } from "../../transport/server.ts";
import { LoadFailed, RowNote } from "../rows.tsx";
import { Sheet } from "../sheet.tsx";
import styles from "./changelog.module.css";
import { messages } from "./messages.ts";
import { usePiSettings } from "./pi-setting.ts";

// A version's heading is a step under the sheet's own title; its parts' ("Added", "Fixed") are quiet, as a group's
// heading over rows is.
function ChangelogHeading({ depth, children }: MarkdownHeadingProps) {
	return (
		<Heading className={depth <= 2 ? styles.version : styles.part} level={depth <= 2 ? 3 : 4} size={6}>
			{children}
		</Heading>
	);
}

/** A version's heading as pi's changelog writes it: "## [1.10.0] - 2026-12-11". */
const VERSION = /^(#{1,2}) \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})$/gm;

/** The changelog with each version's heading in people's words: the version, then its day. */
function readable(markdown: string): string {
	return markdown.replace(VERSION, (_line, marks: string, version: string, day: string) => {
		return `${marks} ${messages.version(version, Date.parse(`${day}T12:00:00`))}`;
	});
}

const COMPONENTS: Partial<MarkdownComponents> = { heading: ChangelogHeading };

/** Which of the changelog the sheet shows: all of it, or what is new since the last version shown; none: closed. */
let showing: "whole" | "unseen" | undefined;
const listeners = new Set<() => void>();

function show(next: typeof showing): void {
	showing = next;
	for (const changed of listeners) changed();
}

/** Opens the changelog over whatever shows. */
export function openChangelog(): void {
	show("whole");
}

/** What's new: pi's `/changelog`. */
export const WhatsNew = defineCommand({ id: "changelog", title: messages.whatsNew, searchTerms: ["Changelog"] });

/** The changelog's sheet and its command, and the look for new notes as the page starts. Mount it once. */
export function ChangelogSheet() {
	const server = useServer();
	const open = useSyncExternalStore(
		(changed) => {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		() => showing,
	);
	// The notes new since the last version shown, with the version this pi is, once the look at the start found some.
	const [unseen, setUnseen] = useState<{ notes: string; version: string }>();
	// The whole changelog: long, so read only when the sheet shows it.
	const [whole, setWhole] = useState<string | "failed">();
	useCommand(WhatsNew, openChangelog);

	useEffect(() => {
		let gone = false;
		Promise.all([server.call("global.changelogUnseen", null), askInfo(server)]).then(
			([read, { piVersion }]) => {
				if (gone || (read.recorded && read.unseen === undefined)) return;
				// Saved as pi saves it; a write that fails shows the notes again next time, no worse.
				server
					.call("global.setSetting", { key: "lastChangelogVersion", value: piVersion, scope: "global" })
					.catch(() => {});
				if (read.unseen !== undefined) setUnseen({ notes: read.unseen, version: piVersion });
			},
			// Nothing new is told this time.
			() => {},
		);
		return () => {
			gone = true;
		};
	}, [server]);
	// New notes show by themselves once: as the sheet, or as one line where the person has them collapsed.
	const settings = usePiSettings();
	const told = useRef(false);
	useEffect(() => {
		if (unseen === undefined || settings === undefined || told.current) return;
		told.current = true;
		if (settings.collapseChangelog !== true) show("unseen");
		else {
			notify("info", messages.updatedTo(unseen.version), {
				actions: [{ label: messages.whatsNew, run: openChangelog }],
			});
		}
	}, [unseen, settings]);

	const load = useCallback(() => {
		setWhole(undefined);
		server.call("global.changelog", null).then(
			({ markdown }) => setWhole(markdown),
			() => setWhole("failed"),
		);
	}, [server]);
	const wanted = open === "whole" && whole === undefined;
	useEffect(() => {
		if (wanted) load();
	}, [wanted, load]);

	const text = open === "unseen" ? unseen?.notes : whole === "failed" ? undefined : whole;
	return (
		<Sheet onClose={() => show(undefined)} open={open !== undefined} title={messages.whatsNew}>
			{open === "whole" && whole === "failed" ? (
				<LoadFailed onRetry={load} text={messages.couldntLoadChangelog} />
			) : text === undefined ? (
				<RowNote>{messages.loading}</RowNote>
			) : text === "" ? (
				<RowNote>{messages.noChangelog}</RowNote>
			) : (
				<div className={styles.changelog} data-changelog="">
					<Markdown components={COMPONENTS} text={readable(text)} />
				</div>
			)}
		</Sheet>
	);
}
