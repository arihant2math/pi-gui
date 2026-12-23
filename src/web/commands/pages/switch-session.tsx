// Switch session…: a page of the command menu that searches every session, in its messages too (`sessions.search`),
// and goes to the one picked. With nothing typed it lists the sessions used last.

import { useEffect, useState } from "react";
import type { SessionMatch } from "../../../protocol/methods.ts";
import { hrefOf } from "../../app/router.ts";
import { TimeAgo } from "../../kit/time-ago.ts";
import { useSessionIndex } from "../../stores/session-index.ts";
import { useServer } from "../../transport/server.ts";
import { defineCommand } from "../commands.ts";
import { MenuMessage, MenuResult } from "../menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../menu-store.ts";
import { messages } from "../messages.ts";

/** Switch session…: opens the session search. pi's `/resume`, so it takes that action's keys. */
export const SwitchSession = defineCommand({
	id: "app.session.resume",
	title: messages.switchSession,
	searchTerms: ["Resume session", "Open session", "Search sessions"],
});

/** How long the field rests before a search is asked for. */
const REST_MS = 150;

/** How many sessions show with nothing typed. */
const RECENT = 20;

type Found = { kind: "searching" } | { kind: "failed" } | { kind: "ready"; query: string; matches: SessionMatch[] };

function SwitchSessionPage({ query }: MenuPageProps) {
	const server = useServer();
	const index = useSessionIndex();
	const wanted = query.trim();
	const [found, setFound] = useState<Found>({ kind: "searching" });
	useEffect(() => {
		if (wanted === "") return;
		let stale = false;
		const timer = setTimeout(() => {
			server.call("sessions.search", { query: wanted }).then(
				(matches) => (stale ? undefined : setFound({ kind: "ready", query: wanted, matches })),
				() => (stale ? undefined : setFound({ kind: "failed" })),
			);
		}, REST_MS);
		return () => {
			stale = true;
			clearTimeout(timer);
		};
	}, [server, wanted]);
	const matches: SessionMatch[] | undefined =
		wanted === ""
			? index.kind === "ready"
				? index.sessions
						.toSorted((a, b) => b.modifiedAt - a.modifiedAt)
						.slice(0, RECENT)
						.map((session) => ({ session, excerpt: undefined }))
				: undefined
			: found.kind === "ready"
				? found.matches
				: undefined;
	if (wanted !== "" && found.kind === "failed") return <MenuMessage>{messages.couldntSearch}</MenuMessage>;
	if (matches === undefined) return <MenuMessage>{messages.searching}</MenuMessage>;
	if (matches.length === 0) return <MenuMessage>{messages.nothingFound}</MenuMessage>;
	return matches.map(({ session, excerpt }) => (
		<MenuResult
			hint={excerpt?.replace(/\s+/g, " ").trim()}
			href={hrefOf({ screen: "session", session: session.id })}
			key={session.id}
			title={(session.name ?? session.firstMessage ?? messages.untitled).replace(/\s+/g, " ").trim()}
			value={session.id}
		>
			<TimeAgo at={session.modifiedAt} />
		</MenuResult>
	));
}

/** The session search, as a page of the command menu. */
export const switchSessionPage: MenuPage = {
	title: messages.switchSessionChip,
	placeholder: messages.switchSessionPlaceholder,
	component: SwitchSessionPage,
};
