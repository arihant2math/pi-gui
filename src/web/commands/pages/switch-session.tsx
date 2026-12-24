// Switch session…: a page of the command menu that lists the sessions and goes to the one picked; pi's `/resume`
// picker in the page. Typing searches names, ids, folders and messages (`sessions.search`, pi's own search: words,
// "phrases", `re:` patterns). Under the field stand the picker's choices: this folder's sessions or all, only the
// named ones, and the order (Threaded puts a fork under the session it came from). As pi's picker, it opens on the
// folder of the session showing, and on every folder where none shows. pi's keys work on the list: Tab switches the
// scope, and the highlighted session is renamed or deleted in place. The session showing is marked.

import { DeleteIcon } from "@earendil-works/elanor-icons-react/delete";
import { EditIcon } from "@earendil-works/elanor-icons-react/edit";
import { Checkbox, SegmentedControl } from "@earendil-works/elanor-react";
import { type MouseEvent, useEffect, useId, useState, useSyncExternalStore } from "react";
import type { SessionMatch, SessionSummary } from "../../../protocol/methods.ts";
import { hrefOf, usePlace } from "../../app/router.ts";
import { stored, useStored } from "../../kit/stored.ts";
import { TimeAgo } from "../../kit/time-ago.ts";
import { errorText, notify } from "../../notices/notices.ts";
import { folderNames } from "../../rail/rail-model.ts";
import { useSessionActions } from "../../rail/session-actions.ts";
import { lastFolder } from "../../start/start-folder.ts";
import { shortPath, useInfo } from "../../stores/info.ts";
import { useSessionIndex } from "../../stores/session-index.ts";
import { useServer } from "../../transport/server.ts";
import { commandKeys, defineCommand, keyCaps, useCommand } from "../commands.ts";
import { MenuGroup, MenuMessage, MenuResult } from "../menu-parts.tsx";
import type { MenuPage, MenuPageProps } from "../menu-store.ts";
import { messages } from "../messages.ts";
import { type ListedSession, type ListOptions, listMatches, listSessions, SORTS } from "./session-list.ts";
import styles from "./switch-session.module.css";

/** Switch session…: opens the session search. pi's `/resume`, so it takes that action's keys. */
export const SwitchSession = defineCommand({
	id: "app.session.resume",
	title: messages.switchSession,
	searchTerms: ["Resume session", "Open session", "Search sessions"],
});

// The picker's own keys, under the ids of pi's actions: handled only while the page shows.
const ToggleSort = defineCommand({ id: "app.session.toggleSort", title: messages.toggleSort });
const ToggleNamed = defineCommand({ id: "app.session.toggleNamedFilter", title: messages.toggleNamed });
const TogglePaths = defineCommand({ id: "app.session.togglePath", title: messages.togglePaths });
const Rename = defineCommand({ id: "app.session.rename", title: messages.renameSession });
const Delete = defineCommand({ id: "app.session.delete", title: messages.deleteHighlighted });
const DeleteWhenEmpty = defineCommand({ id: "app.session.deleteNoninvasive", title: messages.deleteWhenEmpty });

type Scope = ListOptions["scope"];

/** How the list is narrowed and ordered, kept on this device. */
const listOptions = stored<Omit<ListOptions, "scope">>(
	"pi-gui.session-list",
	{ named: false, sort: "threaded", paths: false },
	(raw) => {
		if (typeof raw !== "object" || raw === null) return undefined;
		const { named, sort, paths } = raw as Record<string, unknown>;
		const known = SORTS.find((each) => each === sort);
		return known === undefined ? undefined : { named: named === true, sort: known, paths: paths === true };
	},
);

/** The scope picked while the page shows; none: the one it opens on. The page and its tools share it. */
let pickedScope: Scope | undefined;
const scopeFollowers = new Set<() => void>();

function pickScope(scope: Scope | undefined): void {
	pickedScope = scope;
	for (const changed of scopeFollowers) changed();
}

function followScope(changed: () => void): () => void {
	scopeFollowers.add(changed);
	return () => scopeFollowers.delete(changed);
}

/** The list's scope: the one picked, else this folder while a session shows and every folder otherwise. */
function useScope(): Scope {
	const { route } = usePlace();
	const picked = useSyncExternalStore(followScope, () => pickedScope);
	return picked ?? (route.screen === "session" ? "folder" : "all");
}

/** How long the field rests before a search is asked for. */
const REST_MS = 150;

type Found = { kind: "searching" } | { kind: "failed" } | { kind: "ready"; matches: SessionMatch[] };

/** What the page does to one session in the list's place: asks for its new name, or whether to delete it. */
type Act = { kind: "rename"; session: SessionSummary; back: string } | { kind: "delete"; session: SessionSummary };

/** A refused rename or delete, in the server's words: they say what couldn't be done and why. */
function refused(error: unknown): void {
	notify("error", errorText(error));
}

function titleOf(session: SessionSummary): string {
	return (session.name ?? session.firstMessage ?? messages.untitled).replace(/\s+/g, " ").trim();
}

/** The folder "this folder" means: the showing session's, else the one a new session would start in. */
function useThisFolder(): string | undefined {
	const { route } = usePlace();
	const index = useSessionIndex();
	if (route.screen === "start") return route.folder ?? lastFolder.read() ?? undefined;
	if (route.screen !== "session" || index.kind !== "ready") return undefined;
	return index.sessions.find((each) => each.id === route.session)?.cwd;
}

/** The session the highlighted row stands for, by the field's `aria-activedescendant`. */
function highlighted(rows: readonly ListedSession[]): SessionSummary | undefined {
	const active = document.activeElement?.getAttribute("aria-activedescendant");
	const row = active == null ? null : document.getElementById(active)?.getAttribute("data-menu-row");
	return rows.find(({ session }) => session.id === row)?.session;
}

function SwitchSessionPage({ query, setQuery }: MenuPageProps) {
	const server = useServer();
	const index = useSessionIndex();
	const info = useInfo();
	const actions = useSessionActions();
	const { route } = usePlace();
	const [kept, setOptions] = useStored(listOptions);
	const scope = useScope();
	const options: ListOptions = { ...kept, scope };
	const folder = useThisFolder();
	const [act, setAct] = useState<Act>();
	const [found, setFound] = useState<Found>({ kind: "searching" });
	const wanted = act === undefined ? query.trim() : "";
	const inFolder = scope === "folder" ? folder : undefined;
	// The next opening starts where the page starts, not where this one was left.
	useEffect(() => () => pickScope(undefined), []);
	useEffect(() => {
		if (wanted === "") return;
		let stale = false;
		setFound({ kind: "searching" });
		const timer = setTimeout(() => {
			server.call("sessions.search", { query: wanted, cwd: inFolder }).then(
				(matches) => (stale ? undefined : setFound({ kind: "ready", matches })),
				() => (stale ? undefined : setFound({ kind: "failed" })),
			);
		}, REST_MS);
		return () => {
			stale = true;
			clearTimeout(timer);
		};
	}, [server, wanted, inFolder]);
	const rows: ListedSession[] | undefined =
		wanted === ""
			? index.kind === "ready"
				? listSessions(index.sessions, options, folder)
				: undefined
			: found.kind === "ready"
				? listMatches(found.matches, options)
				: undefined;

	const toggleScope = () => pickScope(scope === "all" ? "folder" : "all");
	const startAct = (kind: Act["kind"]) => () => {
		const session = highlighted(rows ?? []);
		if (session === undefined) return;
		setAct(kind === "delete" ? { kind, session } : { kind, session, back: query });
		if (kind === "rename") setQuery(session.name ?? "");
	};
	useCommand(ToggleSort, () => {
		setOptions({ ...kept, sort: SORTS[(SORTS.indexOf(kept.sort) + 1) % SORTS.length] ?? "threaded" });
	});
	useCommand(ToggleNamed, () => setOptions({ ...kept, named: !kept.named }));
	useCommand(TogglePaths, () => setOptions({ ...kept, paths: !kept.paths }));
	// Handled while the page asks too, where no session is highlighted and they do nothing: left to the browser, Ctrl+R
	// reloads the page and Ctrl+D asks for a bookmark.
	useCommand(Rename, startAct("rename"));
	useCommand(Delete, startAct("delete"));
	// pi's second key for it: only while nothing is typed, so it never takes a word out of the search.
	useCommand(DeleteWhenEmpty, act === undefined && query === "" ? startAct("delete") : undefined);

	if (act?.kind === "rename") {
		const name = query.trim();
		const back = () => {
			setAct(undefined);
			setQuery(act.back);
		};
		const rename = () => {
			actions.rename(act.session.id, name).catch(refused);
			back();
		};
		return (
			<>
				{name === "" ? (
					<MenuMessage>{messages.typeAName}</MenuMessage>
				) : (
					<MenuResult icon={EditIcon} onPick={rename} title={messages.renameTo(name)} value="rename" />
				)}
				<MenuResult onPick={back} title={messages.backToSessions} value="back" />
			</>
		);
	}
	if (act?.kind === "delete") {
		const remove = () => {
			actions.remove(act.session.id).catch(refused);
			setAct(undefined);
		};
		return (
			<MenuGroup title={messages.deleteTitle(titleOf(act.session))}>
				<MenuResult onPick={() => setAct(undefined)} title={messages.cancel} value="keep" />
				<MenuResult
					hint={messages.deleteText}
					icon={DeleteIcon}
					onPick={remove}
					title={messages.deleteAct}
					value="delete"
				/>
			</MenuGroup>
		);
	}
	if (wanted !== "" && found.kind === "failed") return <MenuMessage>{messages.couldntSearch}</MenuMessage>;
	if (rows === undefined) return <MenuMessage>{messages.searching}</MenuMessage>;
	if (rows.length === 0) {
		if (wanted !== "") return <MenuMessage>{messages.nothingFound}</MenuMessage>;
		return <MenuMessage>{options.named ? messages.noneNamed : messages.noneInFolder}</MenuMessage>;
	}
	const names = folderNames([...new Set(rows.map(({ session }) => session.cwd))]);
	const shown = route.screen === "session" ? route.session : undefined;
	return rows.map(({ session, excerpt, depth }) => {
		const where = options.paths
			? shortPath(session.file, info?.home)
			: inFolder === undefined
				? (names.get(session.cwd) ?? session.cwd)
				: undefined;
		const count = session.messageCount === undefined ? undefined : messages.messageCount(session.messageCount);
		const hint = [where, excerpt?.replace(/\s+/g, " ").trim() ?? count]
			.filter((part) => part !== undefined)
			.join(" · ");
		return (
			<MenuResult
				hint={hint === "" ? undefined : hint}
				href={hrefOf({ screen: "session", session: session.id })}
				key={session.id}
				onContinue={folder === undefined ? undefined : toggleScope}
				// A fork stands under the session it came from, set in by its depth.
				title={`${"↳ ".repeat(Math.min(depth, 1))}${"  ".repeat(Math.max(depth - 1, 0))}${titleOf(session)}`}
				value={session.id}
			>
				{session.id === shown ? messages.current : <TimeAgo at={session.modifiedAt} />}
			</MenuResult>
		);
	});
}

/** The picker's choices under the field: the scope, the order, and only the named ones. */
function SessionTools() {
	const [options, setOptions] = useStored(listOptions);
	const scope = useScope();
	const folder = useThisFolder();
	const named = useId();
	// A label's click focuses its control, also where the press kept the focus: the words tick the box themselves.
	const pressWords = (event: MouseEvent) => {
		// The box's own click comes by here too, already handled.
		if (event.defaultPrevented) return;
		event.preventDefault();
		setOptions({ ...options, named: !options.named });
	};
	return (
		<>
			{folder === undefined ? null : (
				<SegmentedControl.Root<Scope>
					aria-label={messages.scope}
					data-session-scope=""
					density="compact"
					onValueChange={([picked]) => {
						if (picked !== undefined) pickScope(picked);
					}}
					value={[scope]}
				>
					<SegmentedControl.Item value="folder">{messages.thisFolder}</SegmentedControl.Item>
					<SegmentedControl.Item value="all">{messages.allFolders}</SegmentedControl.Item>
				</SegmentedControl.Root>
			)}
			<SegmentedControl.Root<ListOptions["sort"]>
				aria-label={messages.order}
				data-session-order=""
				density="compact"
				onValueChange={([sort]) => {
					if (sort !== undefined) setOptions({ ...options, sort });
				}}
				value={[options.sort]}
			>
				{SORTS.map((sort) => (
					<SegmentedControl.Item key={sort} value={sort}>
						{messages.sorts[sort]}
					</SegmentedControl.Item>
				))}
			</SegmentedControl.Root>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: the checkbox inside takes the keys. */}
			<label className={styles.named} htmlFor={named} onClick={pressWords}>
				<Checkbox.Root
					checked={options.named}
					id={named}
					onCheckedChange={(checked) => setOptions({ ...options, named: checked })}
				>
					<Checkbox.Indicator />
				</Checkbox.Root>
				{messages.namedOnly}
			</label>
		</>
	);
}

/** The session search, as a page of the command menu. */
export const switchSessionPage: MenuPage = {
	title: messages.switchSessionChip,
	placeholder: messages.switchSessionPlaceholder,
	// Read as the menu draws them: the keys are pi's, which the page learns after it loaded.
	get hints() {
		const keys = [
			{ key: keyCaps("tab"), does: messages.hintScope, row: true },
			{ key: commandKeys(Rename), does: messages.hintRename, link: true },
			{ key: commandKeys(Delete), does: messages.hintDelete, link: true },
		];
		return keys.flatMap(({ key, ...hint }) => (key === undefined ? [] : [{ key, ...hint }]));
	},
	tools: SessionTools,
	component: SwitchSessionPage,
};
