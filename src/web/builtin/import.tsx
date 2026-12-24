// pi's `/import`: a session's JSONL file from elsewhere, copied into pi's sessions under its own id and opened. It
// asks first, as pi does: a page of the command menu holds the path, lists the `.jsonl` files and folders it leads
// to, and imports the one picked. One made in a folder that isn't here is imported into the showing session's folder,
// once the person said so.

import { FileOpenIcon } from "@earendil-works/elanor-icons-react/file-open";
import { FolderIcon } from "@earendil-works/elanor-icons-react/folder";
import { useEffect, useState } from "react";
import { hrefOf } from "../app/router.ts";
import { defineCommand, keyCaps } from "../commands/commands.ts";
import { MenuGroup, MenuMessage, MenuResult } from "../commands/menu-parts.tsx";
import { type MenuPageProps, openMenu } from "../commands/menu-store.ts";
import { errorText, notify } from "../notices/notices.ts";
import { shortPath } from "../stores/info.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import { pathArgument, pathField } from "./paths.ts";
import type { SessionWorld } from "./world.ts";

const Import = defineCommand({
	id: "import-session",
	title: messages.importSession,
	icon: FileOpenIcon,
	searchTerms: ["Open JSONL"],
});

/** How long the field rests before the folder is listed. */
const REST_MS = 150;

type Found = { path: string; folder: boolean }[];
type Listing = { kind: "loading" } | { kind: "failed"; why: string } | { kind: "ready"; found: Found };

/** A typed path taken apart: its folder and what is typed of the name in it. A bare name is in `cwd`. */
function folderAndName(typed: string, cwd: string): { folder: string; name: string } {
	const whole = typed.startsWith("/") ? typed : `${cwd}/${typed}`;
	const cut = whole.lastIndexOf("/");
	return { folder: whole.slice(0, cut) || "/", name: whole.slice(cut + 1) };
}

/** The page that asks which file: the path typed, and the `.jsonl` files and folders under its folder. */
function importPage(world: SessionWorld, cwd: string) {
	return function ImportPage({ query, setQuery, close }: MenuPageProps) {
		const { server, router } = world;
		const home = world.home();
		const { folder, name } = folderAndName(pathField(query, home) ?? "", cwd);
		const inFolder = (path: string) => (folder === "/" ? `/${path}` : `${folder}/${path}`);
		const typed = inFolder(name);
		const [listing, setListing] = useState<Listing>({ kind: "loading" });
		const [importing, setImporting] = useState(false);
		// The file picked whose folder isn't here, asked about until something else is typed.
		const [gone, setGone] = useState<{ path: string; folder: string; query: string }>();
		useEffect(() => {
			let stale = false;
			const timer = setTimeout(() => {
				server.call("fs.find", { cwd: folder, query: name }).then(
					(found) => (stale ? undefined : setListing({ kind: "ready", found })),
					(error) => (stale ? undefined : setListing({ kind: "failed", why: errorText(error) })),
				);
			}, REST_MS);
			return () => {
				stale = true;
				clearTimeout(timer);
			};
		}, [server, folder, name]);
		const take = (path: string, into?: string) => () => {
			setImporting(true);
			server.call("sessions.import", { path, cwd: into }).then(
				(answer) => {
					if ("folderGone" in answer) {
						setImporting(false);
						setGone({ path, folder: answer.folderGone, query });
						return;
					}
					if (!answer.imported) notify("info", messages.importedBefore);
					router.go(hrefOf({ screen: "session", session: answer.session }));
					close();
				},
				(error) => {
					// The server's words say what couldn't be done and why.
					notify("error", errorText(error));
					close();
				},
			);
		};
		if (importing) return <MenuMessage>{messages.importing}</MenuMessage>;
		if (gone?.query === query) {
			return (
				<MenuGroup title={messages.importFolderGone(shortPath(gone.folder, home))}>
					<MenuResult
						icon={FolderIcon}
						onPick={take(gone.path, cwd)}
						title={messages.importInto(shortPath(cwd, home))}
						value="into"
					/>
				</MenuGroup>
			);
		}
		const named = name.endsWith(".jsonl");
		const found =
			listing.kind === "ready"
				? listing.found.filter(
						(each) => (each.folder || each.path.endsWith(".jsonl")) && inFolder(each.path) !== typed,
					)
				: [];
		return (
			<>
				{named ? (
					<MenuResult
						icon={FileOpenIcon}
						onPick={take(typed)}
						title={messages.importFile(shortPath(typed, home))}
						value="typed"
					/>
				) : null}
				{found.map((each) => {
					const whole = inFolder(each.path);
					const goInto = () => setQuery(`${shortPath(whole, home)}/`);
					return each.folder ? (
						<MenuResult
							icon={FolderIcon}
							key={whole}
							onContinue={goInto}
							onPick={goInto}
							title={each.path}
							value={whole}
						/>
					) : (
						<MenuResult icon={FileOpenIcon} key={whole} onPick={take(whole)} title={each.path} value={whole} />
					);
				})}
				{listing.kind === "failed" ? <MenuMessage>{listing.why}</MenuMessage> : null}
				{listing.kind === "ready" && found.length === 0 && !named ? (
					<MenuMessage>{messages.importNothing}</MenuMessage>
				) : null}
			</>
		);
	};
}

defineSessionBuiltin({
	command: Import,
	slash: { name: "import", description: messages.importSlash, argumentHint: "<path>" },
	run: (world, args) => {
		const home = world.home();
		const cwd = world.state()?.cwd ?? home ?? "/";
		const page = {
			title: messages.importChip,
			placeholder: messages.importPlaceholder,
			hints: [{ key: keyCaps("tab"), does: messages.importHint, row: true }],
			component: importPage(world, cwd),
		};
		// The path typed with the command stands in the field: Enter on its row is the yes pi asks for. It stands there
		// without its quotes, as the field is read whole; with an open quote it stays as typed.
		const path = pathArgument(args ?? "", home);
		openMenu(page, path === undefined ? args : shortPath(path, home));
	},
});
