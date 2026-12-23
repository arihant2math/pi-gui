// From Pi Roam (apps/roam/plugins/chrome/connection.tsx), reading this page's socket.
//
// The page's connection to its server, shown only while it isn't connected: "Connecting…" while a first socket
// opens, "Offline" while the page waits to try again; nothing while connected. A server started anew takes nothing
// from a page loaded before: that is said in the main area's top with Reload, which leads to how to open it again.

import { CloudOffIcon } from "@earendil-works/elanor-icons-react/cloud-off";
import { CloudSyncIcon } from "@earendil-works/elanor-icons-react/cloud-sync";
import { Notice } from "@earendil-works/elanor-react";
import { createContext, use, useSyncExternalStore } from "react";
import type { Connection, ConnectionState } from "../transport/socket.ts";
import styles from "./frame.module.css";
import { messages } from "./messages.ts";

/** The socket whose state the frame shows; none on the fixture page, which reads as connected. */
export const ConnectionContext = createContext<Pick<Connection, "state" | "subscribe"> | undefined>(undefined);

const SHOWN = {
	connecting: { text: messages.connecting, Icon: CloudSyncIcon },
	waiting: { text: messages.offline, Icon: CloudOffIcon },
} as const;

const quiet = { state: (): ConnectionState => "connected", subscribe: () => () => {} };

/** Keep the live region mounted and empty until a disconnect, so its first change is announced too. */
export function ConnectionStatus() {
	const connection = use(ConnectionContext) ?? quiet;
	const state = useSyncExternalStore(connection.subscribe, connection.state);
	const shown = state === "connected" || state === "refused" ? undefined : SHOWN[state];
	return (
		<>
			<output
				aria-label={shown?.text}
				aria-live="polite"
				className={styles.status}
				data-connection={shown === undefined ? undefined : state}
			>
				{shown && <shown.Icon />}
				{shown && <span className={styles.statusLabel}>{shown.text}</span>}
			</output>
			{state === "refused" ? (
				<Notice.Root className={styles.restarted} data-connection="refused" live semantic="warning">
					<Notice.Icon />
					<Notice.Title>{messages.restarted}</Notice.Title>
					<Notice.Actions>
						<Notice.Action onClick={() => location.reload()}>{messages.reload}</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			) : null}
		</>
	);
}
