// "What's new": pi's changelog in a sheet, opened from the General section, by its command (pi's `/changelog`) and,
// after an update, by itself. pi keeps the last version whose notes it showed in its settings, shared with the terminal:
// when the pi this app runs is newer than that, the new notes show once (as one line, a notice, where "Collapse
// changelog" is on) and the version is saved, as pi does. A first run saves the version and shows nothing.

import { Markdown, type MarkdownComponents, type MarkdownHeadingProps } from "@earendil-works/elanor-markdown/react";
import { Heading } from "@earendil-works/elanor-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Methods } from "../../../protocol/methods.ts";
import { defineCommand, useCommand } from "../../commands/commands.ts";
import { notify } from "../../notices/notices.ts";
import { useServer } from "../../transport/server.ts";
import { LoadFailed, RowNote } from "../rows.tsx";
import { Sheet } from "../sheet.tsx";
import styles from "./changelog.module.css";
import { messages } from "./messages.ts";

type Changelog = Methods["global.changelog"]["result"];

// A version's heading is the largest in the sheet, a step under the sheet's own title; its parts' the smallest.
function ChangelogHeading({ depth, children }: MarkdownHeadingProps) {
	return (
		<Heading level={depth <= 2 ? 3 : 4} size={depth <= 2 ? 5 : 6}>
			{children}
		</Heading>
	);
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
	const [log, setLog] = useState<Changelog | "failed">();
	useCommand(WhatsNew, openChangelog);

	useEffect(() => {
		let gone = false;
		const calls = [
			server.call("global.changelog", null),
			server.call("global.info", null),
			server.call("global.settings", {}),
		] as const;
		Promise.all(calls).then(
			([read, { piVersion }, { merged }]) => {
				if (gone) return;
				setLog(read);
				if (read.recorded && read.unseen === undefined) return;
				// Saved as pi saves it; a write that fails shows the notes again next time, no worse.
				server
					.call("global.setSetting", { key: "lastChangelogVersion", value: piVersion, scope: "global" })
					.catch(() => {});
				if (read.unseen === undefined) return;
				if (merged.collapseChangelog !== true) show("unseen");
				else
					notify("info", messages.updatedTo(piVersion), {
						actions: [{ label: messages.whatsNew, run: openChangelog }],
					});
			},
			// Asked again when the sheet opens.
			() => {},
		);
		return () => {
			gone = true;
		};
	}, [server]);

	const load = useCallback(() => {
		setLog(undefined);
		server.call("global.changelog", null).then(setLog, () => setLog("failed"));
	}, [server]);
	// Opened with nothing to show (the look at the start failed, or is still out): asked again.
	const wanted = open !== undefined && (log === undefined || log === "failed");
	useEffect(() => {
		if (wanted) load();
	}, [wanted, load]);

	const text =
		log === undefined || log === "failed"
			? undefined
			: ((open === "unseen" ? log.unseen : undefined) ?? log.markdown);
	return (
		<Sheet onClose={() => show(undefined)} open={open !== undefined} title={messages.whatsNew}>
			{log === "failed" ? (
				<LoadFailed onRetry={load} text={messages.couldntLoadChangelog} />
			) : text === undefined ? (
				<RowNote>{messages.loading}</RowNote>
			) : text === "" ? (
				<RowNote>{messages.noChangelog}</RowNote>
			) : (
				<div className={styles.changelog} data-changelog="">
					<Markdown components={COMPONENTS} text={text} />
				</div>
			)}
		</Sheet>
	);
}
