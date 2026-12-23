// The MCP servers section drawn over its servers: pi's `/mcp` panel. Each server is a fold, the ones that need the
// person first; its name, and under it its state where that isn't "connected". Open, it shows where it is reached and
// written, why it failed, the acts pi offers for it (switch it on or off, also for the project alone; change how its
// tools reach the model; reconnect; sign in and out) and its tools. The states and the tools are a session's: without
// one the section shows what mcp.json says. The files' paths stand at the end, to be edited by hand.

import { Button, ButtonLink, CopyButton } from "@earendil-works/elanor-react";
import { useState } from "react";
import type { McpExposure, McpServerInfo, McpServers } from "../../../protocol/session.ts";
import { ConfirmPopover } from "../../kit/confirm-popover.tsx";
import { ErrorLine } from "../../kit/error-line.tsx";
import rows from "../rows.module.css";
import { ActionRow, FoldRow, PickRow, RowHeading, RowList, RowNote, SwitchRow, TextRow, ValueRow } from "../rows.tsx";
import { Folded } from "./folded.tsx";
import styles from "./mcp.module.css";
import { messages } from "./messages.ts";

const EXPOSURES: McpExposure[] = ["codemode", "direct", "deferred", "hidden"];

/** Which servers stand first: those that need the person, as in pi's panel. */
const ATTENTION: Record<McpServerInfo["state"], number> = {
	"needs-auth": 0,
	failed: 1,
	disconnected: 2,
	connecting: 3,
	unknown: 3,
	connected: 4,
	disabled: 5,
};

/** An act on a connected server, as pi's `/mcp` has it. */
export type McpAct = "reconnect" | "signIn" | "cancelSignIn" | "signOut";

/** What the view takes: the servers, whether they are a session's, and what its acts do. */
export interface McpViewProps {
	mcp: McpServers;
	/** The servers are those of a session: their states and tools are known, and they can be acted on. */
	live: boolean;
	/** A path as people write it. */
	short(path: string): string;
	/** Runs an act of the session's; a rejection's words show under the act. */
	onAct(server: McpServerInfo, act: McpAct): Promise<unknown>;
	/** Saves a change to mcp.json: in the file that defines the server, or for the project alone. */
	onChange(
		server: McpServerInfo,
		change: { enabled?: boolean; exposure?: McpExposure },
		inProject: boolean,
	): Promise<unknown>;
}

/** The section over its servers (see the file's head). */
export function McpView({ mcp, live, short, onAct, onChange }: McpViewProps) {
	const servers = mcp.servers.toSorted(
		(a, b) => ATTENTION[a.state] - ATTENTION[b.state] || a.name.localeCompare(b.name),
	);
	// A server that needs the person opens by itself.
	const [open, setOpen] = useState<ReadonlySet<string>>(
		() =>
			new Set(servers.filter(({ state }) => state === "failed" || state === "needs-auth").map(({ name }) => name)),
	);
	const toggle = (name: string) => {
		const next = new Set(open);
		if (!next.delete(name)) next.add(name);
		setOpen(next);
	};
	return (
		<>
			{mcp.errors.map((error) => (
				<ErrorLine key={error} text={error} />
			))}
			{servers.length === 0 ? (
				<RowNote>{messages.none}</RowNote>
			) : (
				<RowList>
					{servers.map((server) => (
						<Server
							canProject={mcp.projectFile !== undefined}
							key={server.name}
							live={live}
							onAct={onAct}
							onChange={onChange}
							onToggle={() => toggle(server.name)}
							open={open.has(server.name)}
							server={server}
							short={short}
						/>
					))}
				</RowList>
			)}
			<RowHeading>{messages.files}</RowHeading>
			<RowList>
				<ValueRow control={<PathCopy path={mcp.userFile} short={short} />} label={messages.yourFile} />
				{mcp.projectFile === undefined ? null : (
					<ValueRow control={<PathCopy path={mcp.projectFile} short={short} />} label={messages.projectFile} />
				)}
			</RowList>
		</>
	);
}

/** A file's path, the end of it kept in sight where it doesn't fit, and Copy. */
function PathCopy({ path, short }: { path: string; short(path: string): string }) {
	return (
		<span className={styles.path}>
			{/* The path's end is what tells two files apart: it is cut at its start. */}
			<span title={path}>
				<bdi>{short(path)}</bdi>
			</span>
			<CopyButton aria-label={messages.copyPath} value={path} />
		</span>
	);
}

/** One server: its fold, and while open what is known of it and what can be done with it. */
function Server({
	server,
	open,
	onToggle,
	live,
	canProject,
	short,
	onAct,
	onChange,
}: {
	server: McpServerInfo;
	open: boolean;
	onToggle: () => void;
	/** The project has a trusted mcp.json a switch can be written into. */
	canProject: boolean;
} & Pick<McpViewProps, "live" | "short" | "onAct" | "onChange">) {
	const [toolsOpen, setToolsOpen] = useState(false);
	const { state, signIn } = server;
	const builtIn = server.scope === "extension";
	// pi's rule: a server of the person's that the project doesn't override yet can be switched for the project alone.
	const forProject = canProject && server.scope === "user" && server.override === undefined;
	const written = server.override ?? server.file;
	const reconnects = state === "connected" || state === "failed" || state === "disconnected" || state === "needs-auth";
	return (
		<>
			<FoldRow
				description={messages.state(state)}
				label={builtIn ? messages.thisApp : server.name}
				onToggle={onToggle}
				open={open}
			/>
			{!open ? null : (
				<Folded of={server.name}>
					{builtIn ? null : <TextRow empty="" text={server.target} whole />}
					{state === "disconnected" ? <TextRow empty="" text={messages.reconnectsLater} whole /> : null}
					{server.error === undefined ? null : (
						<li className={styles.reason}>
							<ErrorLine text={server.error} />
						</li>
					)}
					{signIn === undefined ? null : (
						<ValueRow
							control={
								<span className={rows.acts}>
									{signIn.url === undefined ? null : (
										<ButtonLink
											density="compact"
											hierarchy="secondary"
											href={signIn.url}
											rel="noopener noreferrer"
											target="_blank"
										>
											{messages.openAgain}
										</ButtonLink>
									)}
									<Button
										density="compact"
										hierarchy="tertiary"
										onClick={() => void onAct(server, "cancelSignIn")}
									>
										{messages.cancel}
									</Button>
								</span>
							}
							label={messages.signingIn}
						/>
					)}
					{live && state === "needs-auth" && signIn === undefined ? (
						<ActionRow label={messages.signIn} onChoose={() => onAct(server, "signIn")} />
					) : null}
					{/* Kept while it connects, so the row doesn't come and go under the pointer. */}
					{live && (reconnects || state === "connecting") ? (
						<ActionRow
							disabled={state === "connecting"}
							label={messages.reconnect}
							onChoose={() => onAct(server, "reconnect")}
						/>
					) : null}
					{live && state === "connected" && server.oauth ? (
						<ValueRow
							control={
								<ConfirmPopover
									act={messages.signOutAct}
									onConfirm={() => onAct(server, "signOut")}
									text={messages.signOutText}
									title={messages.signOutOf(server.name)}
									trigger={
										<Button density="compact" hierarchy="tertiary">
											{messages.signOut}
										</Button>
									}
								/>
							}
							label={messages.signedIn}
						/>
					) : null}
					{builtIn ? null : (
						<>
							<SwitchRow
								checked={server.enabled}
								description={written === undefined ? undefined : messages.savedIn(short(written))}
								label={messages.use}
								onChange={(enabled) => onChange(server, { enabled }, false)}
							/>
							{forProject ? (
								<ActionRow
									label={server.enabled ? messages.offHere : messages.onHere}
									onChoose={() => onChange(server, { enabled: !server.enabled }, true)}
								/>
							) : null}
							<PickRow
								label={messages.exposure}
								onPick={(exposure) => onChange(server, { exposure }, false)}
								options={EXPOSURES.map((value) => ({ value, label: messages.exposureOf(value) }))}
								value={server.exposure}
							/>
						</>
					)}
					{state !== "connected" ? null : (
						<>
							<FoldRow
								count={server.tools.length}
								label={messages.tools}
								onToggle={() => setToolsOpen(!toolsOpen)}
								open={toolsOpen}
							/>
							{!toolsOpen ? null : server.tools.length === 0 ? (
								<TextRow empty={messages.noTools} text="" />
							) : (
								server.tools.map((tool) => (
									<ValueRow
										description={tool.description === "" ? undefined : tool.description}
										key={tool.name}
										label={<span className={styles.tool}>{tool.name}</span>}
										// Said only where the tool differs from its server.
										value={tool.exposure === server.exposure ? undefined : messages.exposureOf(tool.exposure)}
									/>
								))
							)}
						</>
					)}
				</Folded>
			)}
		</>
	);
}
