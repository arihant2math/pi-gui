// The MCP servers section of the settings modal: pi's `/mcp`. Over a session it shows that session's servers as they
// are connected and acts on them; without one, what mcp.json says for the folder. A change to mcp.json is written
// by the server as pi writes it; the session under the modal then reloads to follow it, as pi's `/reload` does.

import "../../trust/commands.tsx";
import "./command.ts";
import { HubIcon } from "@earendil-works/elanor-icons-react/hub";
import { Button } from "@earendil-works/elanor-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { McpServers } from "../../../protocol/session.ts";
import { ErrorLine } from "../../kit/error-line.tsx";
import { errorText } from "../../notices/notices.ts";
import { shortPath, useInfo } from "../../stores/info.ts";
import { useOpenSessions } from "../../stores/open-sessions.ts";
import { useServer } from "../../transport/server.ts";
import { TrustRow } from "../../trust/trust-row.tsx";
import { useSettingsFolder } from "../folder.ts";
import { LoadFailed, RowNote } from "../rows.tsx";
import { defineSettingsSection } from "../sections.ts";
import { McpView } from "./mcp-view.tsx";
import { messages } from "./messages.ts";

/** What mcp.json says for a folder, read while no session's servers show and again when the file changes. */
function useConfigured(cwd: string | undefined, wanted: boolean) {
	const server = useServer();
	const [read, setRead] = useState<{ cwd: string | undefined; mcp: McpServers } | "failed">();
	const load = useCallback(
		() =>
			server.call("global.mcpServers", cwd === undefined ? {} : { cwd }).then(
				(mcp) => setRead({ cwd, mcp }),
				() => setRead((now) => (typeof now === "object" ? now : "failed")),
			),
		[server, cwd],
	);
	useEffect(() => {
		if (!wanted) return;
		void load();
		// Trust decides whether a project's file is read.
		return server.on("global.changed", ({ what }) => {
			if (what === "mcp" || what === "settings") void load();
		});
	}, [server, load, wanted]);
	return { read: typeof read === "object" && read.cwd !== cwd ? undefined : read, load };
}

function Mcp() {
	const server = useServer();
	const home = useInfo()?.home;
	const { cwd, session } = useSettingsFolder();
	const sessions = useOpenSessions();
	// The session under the modal, once its host is up: its servers are the ones that show.
	const live = useSyncExternalStore(sessions.subscribe, () => {
		const state = session === undefined ? undefined : sessions.read(session)?.conversations.get("main");
		return state?.live === true ? state.session : undefined;
	});
	const configured = useConfigured(cwd, live === undefined);
	/** A change the session hasn't taken yet, and why not when a reload was refused. */
	const [stale, setStale] = useState<{ refused: string | undefined }>();

	const reload = async () => {
		if (session === undefined) return;
		try {
			await server.call("session.reload", { session });
			setStale(undefined);
		} catch (error) {
			setStale({ refused: errorText(error) });
		}
	};

	const mcp = live?.mcp ?? (typeof configured.read === "object" ? configured.read.mcp : undefined);
	if (mcp === undefined) {
		if (configured.read === "failed") return <LoadFailed onRetry={configured.load} text={messages.couldntLoad} />;
		return <RowNote>{messages.loading}</RowNote>;
	}
	return (
		<>
			{stale === undefined ? null : (
				<>
					<RowNote
						end={
							<Button density="compact" hierarchy="secondary" onClick={reload}>
								{messages.reload}
							</Button>
						}
					>
						{messages.stale}
					</RowNote>
					<ErrorLine text={stale.refused} />
				</>
			)}
			<McpView
				live={live !== undefined}
				mcp={mcp}
				onAct={(target, act) =>
					session === undefined
						? Promise.resolve()
						: server.call("session.mcpAct", { session, server: target.name, act })
				}
				onChange={async (target, change, inProject) => {
					await server.call("global.setMcpServer", { name: target.name, cwd, ...change, inProject });
					if (live === undefined) return;
					// A session takes mcp.json as it reloads; one at work can't, and says so until it is asked again.
					setStale({ refused: undefined });
					if (!live.activity.running) await reload();
				}}
				short={(path) => shortPath(path, home)}
			/>
			{cwd === undefined ? null : <TrustRow cwd={cwd} />}
		</>
	);
}

defineSettingsSection({ id: "mcp", title: messages.title, icon: HubIcon, component: Mcp });
