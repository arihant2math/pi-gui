// A fixture's world: the page's contexts over a fake server and a place kept in memory, so any view draws as it
// does in the app, with no network and no change to the address bar.

import { type ReactNode, useState } from "react";
import { memoryRouter } from "../app/router.ts";
import { World } from "../app/world.tsx";
import type { Connection, ConnectionState } from "../transport/socket.ts";
import { type Answers, type FakeServer, fakeServer } from "./fake-server.ts";

/** The world of a fixture: `answers` are what its server says, `href` where the page is. */
export function FixtureWorld({
	answers = {},
	href = "/",
	connection,
	children,
}: {
	answers?: Answers;
	href?: string;
	/** The socket's state the frame shows; none reads as connected. */
	connection?: ConnectionState;
	/** The view, or a function given the server to push events with. */
	children: ReactNode | ((server: FakeServer) => ReactNode);
}) {
	const [server] = useState(() => fakeServer(answers));
	const [router] = useState(() => memoryRouter(href));
	return (
		<World
			connection={connection === undefined ? undefined : stuck(server, connection)}
			router={router}
			server={server}
		>
			{typeof children === "function" ? children(server) : children}
		</World>
	);
}

/** `server` as a socket that stays in `state`. */
function stuck(server: FakeServer, state: ConnectionState): Connection {
	return { ...server, state: () => state, subscribe: () => () => {}, onReconnect: () => () => {}, retry: () => {} };
}
