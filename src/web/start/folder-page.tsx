// Change folder…: a page of the command menu that picks the folder a new session works in. With nothing typed, or
// words, it lists the folders worked in lately; a typed path lists the folders inside it, a folder at a time: Enter
// picks the highlighted one, Tab goes into it.

import { FolderIcon } from "@earendil-works/elanor-icons-react/folder";
import { useEffect, useState } from "react";
import { hrefOf, useRouter } from "../app/router.ts";
import { defineCommand } from "../commands/commands.ts";
import { appleDevice } from "../commands/key-events.ts";
import { MenuGroup, MenuMessage, MenuResult } from "../commands/menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../commands/menu-store.ts";
import { rankLabel } from "../commands/rank.ts";
import { errorText } from "../notices/notices.ts";
import { fullPath, shortPath, useInfo } from "../stores/info.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";

/** Change folder…: opens the folder picker. Handled where a folder is chosen: the start screen. */
export const ChangeFolder = defineCommand({
	id: "change-folder",
	title: messages.changeFolderCommand,
	icon: FolderIcon,
	searchTerms: ["Working directory", "cwd", "Project"],
});

/** A typed path split into the folder to list and the start of a name inside it. */
export function splitPath(path: string): { folder: string; partial: string } {
	const at = path.lastIndexOf("/");
	return { folder: at <= 0 ? "/" : path.slice(0, at), partial: path.slice(at + 1) };
}

type Listed = { kind: "loading" } | { kind: "failed"; why: string } | { kind: "ready"; of: string; folders: string[] };

function FolderPage({ query, setQuery, close }: MenuPageProps) {
	const server = useServer();
	const router = useRouter();
	const info = useInfo();
	const typed = query.trim();
	const isPath = typed.startsWith("/") || typed.startsWith("~");
	const { folder, partial } = splitPath(fullPath(typed, info?.home));
	const [recent, setRecent] = useState<string[]>();
	const [listed, setListed] = useState<Listed>({ kind: "loading" });
	useEffect(() => {
		server.call("fs.recentFolders", null).then(setRecent, () => setRecent([]));
	}, [server]);
	useEffect(() => {
		if (!isPath) return;
		let stale = false;
		server.call("fs.folders", { path: folder }).then(
			(answer) => {
				// A folder comes as its name or as its whole path: both read as the path.
				const folders = answer.folders.map((each) => (each.startsWith("/") ? each : join(answer.path, each)));
				if (!stale) setListed({ kind: "ready", of: folder, folders });
			},
			(error: unknown) => (stale ? undefined : setListed({ kind: "failed", why: errorText(error) })),
		);
		return () => {
			stale = true;
		};
	}, [server, folder, isPath]);
	const pick = (cwd: string) => () => {
		close();
		router.go(hrefOf({ screen: "start", folder: cwd }), router.place().route.screen === "start" ? "replace" : "push");
	};
	const row = (cwd: string) => (
		<MenuResult
			icon={FolderIcon}
			key={cwd}
			onContinue={() => setQuery(`${shortPath(cwd, info?.home)}/`)}
			onPick={pick(cwd)}
			title={shortPath(cwd, info?.home)}
			value={cwd}
		/>
	);
	if (!isPath) {
		if (recent === undefined) return <MenuMessage>{messages.loading}</MenuMessage>;
		const matches = recent
			.map((cwd) => ({ cwd, score: rankLabel(typed, cwd) }))
			.filter(({ score }) => score > 0)
			.sort((a, b) => b.score - a.score);
		if (matches.length === 0) return <MenuMessage>{messages.nothingFound}</MenuMessage>;
		return <MenuGroup title={messages.recent}>{matches.map(({ cwd }) => row(cwd))}</MenuGroup>;
	}
	if (listed.kind === "failed") return <MenuMessage>{messages.couldntList(listed.why)}</MenuMessage>;
	if (listed.kind === "loading" || listed.of !== folder) return <MenuMessage>{messages.loading}</MenuMessage>;
	const inside = listed.folders
		.map((cwd) => ({ cwd, score: rankLabel(partial, cwd.slice(cwd.lastIndexOf("/") + 1)) }))
		.filter(({ score }) => score > 0)
		// Equal matches keep the server's order (by name, hidden folders last).
		.sort((a, b) => b.score - a.score);
	return (
		<>
			{partial === "" ? (
				<MenuResult
					icon={FolderIcon}
					onPick={pick(folder)}
					title={messages.use(shortPath(folder, info?.home))}
					value={`use ${folder}`}
				/>
			) : null}
			{inside.map(({ cwd }) => row(cwd))}
			{partial !== "" && inside.length === 0 ? <MenuMessage>{messages.nothingFound}</MenuMessage> : null}
		</>
	);
}

function join(folder: string, name: string): string {
	return folder.endsWith("/") ? `${folder}${name}` : `${folder}/${name}`;
}

/** The folder picker, as a page of the command menu. */
export const folderPage: MenuPage = {
	title: messages.folderChip,
	placeholder: messages.folderPlaceholder,
	hints: [
		{ key: appleDevice() ? "↩" : "Enter", does: messages.hintChoose },
		{ key: appleDevice() ? "⇥" : "Tab", does: messages.hintGoInto },
	],
	component: FolderPage,
};
