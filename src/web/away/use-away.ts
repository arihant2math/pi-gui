// Whether the Mac stays awake with nobody at it and lets phones in, as the server says it: asked for by what shows it,
// and followed from then on.

import { use, useEffect, useState } from "react";
import type { AwayState } from "../../protocol/methods.ts";
import { ConnectionContext } from "../app/connection.tsx";
import { useServer } from "../transport/server.ts";

/** How it stands, followed; `undefined` until the server answered. */
export function useAway(): AwayState | undefined {
	const server = useServer();
	const connection = use(ConnectionContext);
	const [state, setState] = useState<AwayState>();
	useEffect(() => {
		let gone = false;
		const ask = () =>
			server.call("away.state", null).then(
				(answer) => (gone ? undefined : setState(answer)),
				() => {},
			);
		void ask();
		const unfollow = server.on("away.changed", setState);
		const unfollowDrops = connection?.onReconnect(ask);
		return () => {
			gone = true;
			unfollow();
			unfollowDrops?.();
		};
	}, [server, connection]);
	return state;
}
