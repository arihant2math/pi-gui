// The page: the frame with the rail, the screen the address names, and what stands over them (the command menu, the
// settings modal). Everything it reads comes from the world around it (world.tsx), so the fixture page draws the same
// tree over a fake server.

import { EmptyState } from "@earendil-works/elanor-react";
import { useEffect, useSyncExternalStore } from "react";
import { CommandMenu } from "../commands/menu.tsx";
import { RailView } from "../rail/rail.tsx";
import { RailCompact } from "../rail/rail-compact.tsx";
import { RailFoot } from "../rail/rail-foot.tsx";
import { UnreadHold } from "../rail/use-rail.ts";
import { SettingsModal } from "../settings/settings-modal.tsx";
import { StartScreen } from "../start/start-screen.tsx";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useSessionIndex } from "../stores/session-index.ts";
import { AppCommands } from "./app-commands.tsx";
import { AppFrame } from "./frame.tsx";
import { messages } from "./messages.ts";
import { type Route, usePlace } from "./router.ts";
import { SessionScreen } from "./session-screen.tsx";
import { ViewBoundary } from "./view-boundary.tsx";

const rail = <RailView />;
const compact = <RailCompact />;
const foot = (form: Parameters<Parameters<typeof AppFrame>[0]["foot"]>[0]) => <RailFoot form={form} />;

/** The page (see the file's head). */
export function App() {
	const { route } = usePlace();
	const title = useScreenTitle(route);
	useEffect(() => {
		document.title = title === undefined ? messages.pi : messages.titled(title);
	}, [title]);
	return (
		<>
			<AppCommands />
			<UnreadHold />
			<AppFrame compact={compact} foot={foot} rail={rail} title={title}>
				<ViewBoundary code={[route.screen, route.screen === "session" ? route.session : undefined]}>
					<Screen route={route} />
				</ViewBoundary>
			</AppFrame>
			<CommandMenu />
			<SettingsModal />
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
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={1}>{messages.notFound}</EmptyState.Title>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			);
	}
}

/** The screen's name: a session's title as the page knows it, else as the list has it. */
function useScreenTitle(route: Route): string | undefined {
	const open = useOpenSessions();
	const live = useSyncExternalStore(open.subscribe, open.summaries);
	const index = useSessionIndex();
	if (route.screen === "start") return messages.newSession;
	if (route.screen !== "session") return undefined;
	const listed = index.kind === "ready" ? index.sessions.find((each) => each.id === route.session) : undefined;
	const line = [live.get(route.session)?.title, listed?.name, listed?.firstMessage]
		.map((title) => title?.replace(/\s+/g, " ").trim())
		.find((title) => title !== undefined && title !== "");
	return line ?? messages.newSession;
}
