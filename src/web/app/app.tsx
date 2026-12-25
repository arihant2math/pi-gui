// The page: the frame with the rail, the screen the address names, and what stands over them (the command menu, the
// settings modal). Everything it reads comes from the world around it (world.tsx), so the fixture page draws the same
// tree over a fake server. The browser tab's title is the page's too: the session's name and its folder, as pi titles
// its terminal, with a mark before them while a session wants the person (attention.ts). What an extension sets as
// the terminal's title is the terminal's, and is not shown here.

import { ButtonLink, EmptyState } from "@earendil-works/elanor-react";
import { useEffect, useSyncExternalStore } from "react";
import type { SessionSummary } from "../../protocol/methods.ts";
import { PageBuiltins } from "../builtin/builtins.tsx";
import { turnOnNotifications } from "../builtin/notifications.ts";
import { GuiHold } from "../canvas/gui-hold.tsx";
import { CommandMenu } from "../commands/menu.tsx";
import { RailView } from "../rail/rail.tsx";
import { RailCompact } from "../rail/rail-compact.tsx";
import { RailFoot } from "../rail/rail-foot.tsx";
import { UnreadHold } from "../rail/use-rail.ts";
import { ChangelogSheet } from "../settings/pi/changelog.tsx";
import { SettingsModal } from "../settings/settings-modal.tsx";
import { StartScreen } from "../start/start-screen.tsx";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { type SessionIndex, useSessionIndexStore } from "../stores/session-index.ts";
import styles from "./app.module.css";
import { AppCommands } from "./app-commands.tsx";
import { useAttention } from "./attention.ts";
import { AppFrame } from "./frame.tsx";
import { messages } from "./messages.ts";
import { hrefOf, type Route, usePlace } from "./router.ts";
import { SessionScreen } from "./session-screen.tsx";
import { ViewBoundary } from "./view-boundary.tsx";

const rail = <RailView />;
const compact = <RailCompact />;
const foot = (form: Parameters<Parameters<typeof AppFrame>[0]["foot"]>[0]) => <RailFoot form={form} />;

/** The page (see the file's head). */
export function App() {
	const { route } = usePlace();
	const title = useScreenTitle(route);
	const folder = useSessionFolder(route);
	const marked = useAttention(turnOnNotifications);
	useEffect(() => {
		const words = title === undefined ? messages.pi : messages.titled(title, folder);
		document.title = marked ? messages.titleMark + words : words;
	}, [title, folder, marked]);
	return (
		<>
			<AppCommands />
			<PageBuiltins />
			<UnreadHold />
			<GuiHold />
			{/* The start screen names itself in its content, as Pi Roam's. */}
			<AppFrame compact={compact} foot={foot} rail={rail} title={route.screen === "session" ? title : undefined}>
				<ViewBoundary code={[route.screen, route.screen === "session" ? route.session : undefined]}>
					<Screen route={route} />
				</ViewBoundary>
			</AppFrame>
			<CommandMenu />
			<SettingsModal />
			<ChangelogSheet />
		</>
	);
}

function Screen({ route }: { route: Route }) {
	switch (route.screen) {
		case "start":
			return <StartScreen folder={route.folder} />;
		case "session":
			return <SessionScreen key={route.session} session={route.session} />;
		case "missing":
			return (
				<div className={styles.missing}>
					<EmptyState.Root>
						<EmptyState.Body>
							<EmptyState.Copy>
								<EmptyState.Title level={1}>{messages.notFound}</EmptyState.Title>
							</EmptyState.Copy>
							<EmptyState.Actions>
								<ButtonLink hierarchy="secondary" href={hrefOf({ screen: "start" })}>
									{messages.newSession}
								</ButtonLink>
							</EmptyState.Actions>
						</EmptyState.Body>
					</EmptyState.Root>
				</div>
			);
	}
}

/** What the list says of `session`. The page follows only strings of it: the list is a new one several times a second. */
function listedSession(index: SessionIndex, session: string | undefined): SessionSummary | undefined {
	return index.kind === "ready" ? index.sessions.find((each) => each.id === session) : undefined;
}

/** The name of the folder the session showing works in, as pi's terminal title has it. */
function useSessionFolder(route: Route): string | undefined {
	const store = useSessionIndexStore();
	const open = useOpenSessions();
	const session = route.screen === "session" ? route.session : undefined;
	// The page's own open of it comes first: a session without a file yet is in no list, and one whose folder is gone
	// is listed under that folder but works in another.
	const opened = useSyncExternalStore(open.subscribe, () =>
		session === undefined ? undefined : open.read(session)?.cwd,
	);
	const listed = useSyncExternalStore(store.subscribe, () => listedSession(store.read(), session)?.cwd);
	return (opened ?? listed)?.split("/").findLast((part) => part !== "");
}

/** The screen's name: a session's name as the list has it, else its first message. */
function useScreenTitle(route: Route): string | undefined {
	const store = useSessionIndexStore();
	return useSyncExternalStore(store.subscribe, () => {
		if (route.screen === "start") return messages.newSession;
		if (route.screen !== "session") return undefined;
		const listed = listedSession(store.read(), route.session);
		const line = [listed?.name, listed?.firstMessage]
			.map((title) => title?.replace(/\s+/g, " ").trim())
			.find((title) => title !== undefined && title !== "");
		return line ?? messages.newSession;
	});
}
