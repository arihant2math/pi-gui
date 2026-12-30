// Everything a view of the page reads from context, around `children`: the server, the place, the stores over them,
// and the page-wide holds (theme, text size, keys, notices). The app gives it its socket and the browser's history;
// the fixture page a fake server and a place kept in memory.

import { type ReactNode, useEffect, useState } from "react";
import { KeyDispatch } from "../commands/key-dispatch.ts";
import { NoticeColumn } from "../notices/notice-column.tsx";
import { OpenSessionsContext, openSessions } from "../stores/open-sessions.ts";
import { SessionIndexContext, sessionIndexStore } from "../stores/session-index.ts";
import { type Server, ServerContext } from "../transport/server.ts";
import type { Connection } from "../transport/socket.ts";
import { AppearanceHold } from "./appearance.ts";
import { ConnectionContext } from "./connection.tsx";
import { Providers } from "./providers.tsx";
import { followLink, type Router, RouterContext } from "./router.ts";
import { TextSizeHold } from "./text-size.tsx";
import { ThemeHold } from "./theme.ts";
import styles from "./world.module.css";

/** The page's world around `children` (see the file's head); `connection` is the socket where there is one. */
export function World({
	server,
	router,
	connection,
	children,
}: {
	server: Server;
	router: Router;
	connection?: Connection;
	children: ReactNode;
}) {
	const [index] = useState(() => sessionIndexStore(server));
	const [open] = useState(() => openSessions(server));
	// Back after a drop, what the page follows is asked for anew: the events in between are gone.
	useEffect(
		() =>
			connection?.onReconnect(() => {
				index.load();
				open.reopenAll();
			}),
		[connection, index, open],
	);
	// A session its host replaced (an extension's fork or switch) is followed to the new one while it shows.
	useEffect(
		() =>
			open.onReplaced((from, to) => {
				const { route } = router.place();
				if (route.screen === "session" && route.session === from)
					router.go(`/s/${encodeURIComponent(to)}`, "replace");
			}),
		[open, router],
	);
	return (
		<Providers>
			<ServerContext value={server}>
				<ConnectionContext value={connection}>
					<RouterContext value={router}>
						<SessionIndexContext value={index}>
							<OpenSessionsContext value={open}>
								{/* biome-ignore lint/a11y/noStaticElementInteractions: clicks on links inside bubble here; the links are the controls. */}
								{/* biome-ignore lint/a11y/useKeyWithClickEvents: a link's Enter is a click already. */}
								<div className={styles.world} onClick={(event) => followLink(event, router)}>
									<ThemeHold />
									<TextSizeHold />
									<AppearanceHold />
									<KeyDispatch />
									{children}
									<NoticeColumn />
								</div>
							</OpenSessionsContext>
						</SessionIndexContext>
					</RouterContext>
				</ConnectionContext>
			</ServerContext>
		</Providers>
	);
}
