// From Pi Roam (apps/roam/plugins/chrome/connection.tsx), reading this page's socket.
//
// The page's connection to its server, shown only while it isn't connected: "Connecting…" while a first socket
// opens, "Offline" while the page waits to try again, which a press does at once; nothing while connected (`ConnectionStatus`, in the title row).
// A server started anew takes nothing from a page loaded before: that is said in the main area's top with Reload,
// which leads to how to open it again (`ServerRestarted`).

import { CloudOffIcon } from "@earendil-works/elanor-icons-react/cloud-off";
import { CloudSyncIcon } from "@earendil-works/elanor-icons-react/cloud-sync";
import { Notice } from "@earendil-works/elanor-react";
import { createContext, use, useSyncExternalStore } from "react";
import type { Connection, ConnectionState } from "../transport/socket.ts";
import styles from "./frame.module.css";
import { messages } from "./messages.ts";

/** The socket whose state the frame shows; none on the fixture page, which reads as connected. */
export const ConnectionContext = createContext<
	Pick<Connection, "state" | "subscribe" | "onReconnect" | "retry"> | undefined
>(undefined);

const SHOWN = {
	connecting: { text: messages.connecting, Icon: CloudSyncIcon },
	waiting: { text: messages.offline, Icon: CloudOffIcon },
} as const;

const quiet: Pick<Connection, "state" | "subscribe"> = { state: () => "connected", subscribe: () => () => {} };

/** The state of the frame's socket, followed. */
function useConnectionState(): ConnectionState {
	const connection = use(ConnectionContext) ?? quiet;
	return useSyncExternalStore(connection.subscribe, connection.state);
}

/** Keep the live region mounted and empty until a disconnect, so its first change is announced too. */
export function ConnectionStatus() {
	const state = useConnectionState();
	const retry = use(ConnectionContext)?.retry;
	const shown = state === "connected" || state === "refused" ? undefined : SHOWN[state];
	const content = shown && (
		<>
			<shown.Icon />
			<span className={styles.statusLabel}>{shown.text}</span>
		</>
	);
	return (
		<output
			aria-label={shown?.text}
			aria-live="polite"
			className={styles.status}
			data-connection={shown === undefined ? undefined : state}
		>
			{state === "waiting" ? (
				<button className={styles.retry} onClick={retry} title={messages.tryAgain} type="button">
					{content}
				</button>
			) : (
				content
			)}
		</output>
	);
}

/** The line saying the server was started anew, with Reload; nothing otherwise. */
export function ServerRestarted() {
	if (useConnectionState() !== "refused") return null;
	return (
		<Notice.Root className={styles.restarted} data-connection="refused" live semantic="warning">
			<Notice.Icon />
			<Notice.Title>{messages.restarted}</Notice.Title>
			<Notice.Actions>
				<Notice.Action onClick={() => location.reload()}>{messages.reload}</Notice.Action>
			</Notice.Actions>
		</Notice.Root>
	);
}
