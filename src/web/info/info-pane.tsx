// The Session info pane: what pi's `/session` prints and what its footer shows beside the figures under the
// composer, as plain rows in groups. The session (name, id, file, folder, branch, where it was forked from), the
// conversation's counts, tokens, cost (by model where several answered), the context, pi's cache warming, the tools
// (each a switch while the session is live), and what went wrong as it started. Everything is read from the session's
// snapshot and state.

import { InfoIcon } from "@earendil-works/elanor-icons-react/info";
import { CopyButton } from "@earendil-works/elanor-react";
import { useEffect, useMemo, useState } from "react";
import type { Methods } from "../../protocol/methods.ts";
import type { Diagnostic, ToolInfo } from "../../protocol/session.ts";
import { hrefOf } from "../app/router.ts";
import type { ConversationState } from "../conversation/index.ts";
import { compactions } from "../conversation/model/usage.ts";
import { definePane, type PaneProps } from "../panes/panes.ts";
import { settingAt } from "../settings/pi/settings.ts";
import { FoldRow, RowHeading, RowList, SwitchRow, TextRow, ValueRow } from "../settings/rows.tsx";
import { shortPath, useInfo } from "../stores/info.ts";
import { useModels } from "../stores/models.ts";
import { useConversation } from "../stores/open-sessions.ts";
import { useSessionIndex } from "../stores/session-index.ts";
import { useServer } from "../transport/server.ts";
import { costByModel, showsBreakdown } from "./info-model.ts";
import styles from "./info-pane.module.css";
import { messages } from "./messages.ts";

function InfoPane({ session }: PaneProps) {
	const state = useConversation(session, "main");
	return (
		<div className={styles.pane} data-session-info="">
			{state === undefined ? null : <Info session={session} state={state} />}
		</div>
	);
}

/** Every group of the pane over a conversation's state. */
export function Info({ session, state }: { session: string; state: ConversationState }) {
	const { entries } = state;
	const { stats, model, tools, diagnostics, gitBranch } = state.session;
	const costs = useMemo(() => costByModel(entries), [entries]);
	const compacted = useMemo(() => compactions(entries), [entries]);
	const context = stats.contextUsage;
	const chosen = model === undefined ? undefined : `${model.provider}/${model.id}`;
	const offered = useModels();
	const nameOf = (each: string) =>
		(offered.kind === "ready"
			? offered.models.find((model) => `${model.provider}/${model.id}` === each)?.name
			: undefined) ?? each.slice(each.indexOf("/") + 1);
	return (
		<>
			<About state={state} gitBranch={gitBranch} />

			<RowHeading>{messages.conversation}</RowHeading>
			<RowList>
				<ValueRow label={messages.messages} value={messages.count(stats.totalMessages)} />
				<ValueRow label={messages.fromYou} value={messages.count(stats.userMessages)} />
				<ValueRow label={messages.fromPi} value={messages.count(stats.assistantMessages)} />
				<ValueRow label={messages.toolCalls} value={messages.count(stats.toolCalls)} />
				<ValueRow label={messages.toolResults} value={messages.count(stats.toolResults)} />
				{compacted === 0 ? null : <ValueRow label={messages.compactions} value={messages.count(compacted)} />}
			</RowList>

			<RowHeading>{messages.tokens}</RowHeading>
			<RowList>
				<ValueRow label={messages.input} value={messages.count(stats.tokens.input)} />
				<ValueRow label={messages.output} value={messages.count(stats.tokens.output)} />
				<ValueRow label={messages.cacheRead} value={messages.count(stats.tokens.cacheRead)} />
				<ValueRow label={messages.cacheWrite} value={messages.count(stats.tokens.cacheWrite)} />
				<ValueRow label={messages.total} value={messages.count(stats.tokens.total)} />
			</RowList>

			<RowHeading>{messages.cost}</RowHeading>
			<RowList>
				<ValueRow label={messages.total} value={messages.money(stats.cost)} />
				{showsBreakdown(costs, chosen)
					? costs.map((each) => (
							<ValueRow
								key={each.model ?? ""}
								label={each.model === undefined ? messages.toolsAndSummaries : nameOf(each.model)}
								value={messages.modelCost(each.cost, each.tokens)}
							/>
						))
					: null}
			</RowList>

			{context === undefined ? null : (
				<>
					<RowHeading>{messages.context}</RowHeading>
					<RowList>
						<ValueRow
							label={messages.used}
							value={
								context.tokens === null
									? messages.contextUnknown
									: messages.contextUsed(context.tokens, context.tokens / context.contextWindow)
							}
						/>
						<ValueRow label={messages.window} value={messages.count(context.contextWindow)} />
					</RowList>
				</>
			)}

			{state.live ? <CacheWarming session={session} stats={stats} /> : null}

			<Tools live={state.live} session={session} tools={tools} />

			<Startup diagnostics={diagnostics} />
		</>
	);
}

/** The session itself: its name, id, file, folder, branch, when it began and what it was forked from. */
function About({ state, gitBranch }: { state: ConversationState; gitBranch: string | undefined }) {
	const info = useInfo();
	const index = useSessionIndex();
	const { file } = state;
	// When it began and what it was forked from are the session list's to say, once the session has a file.
	const sessions = index.kind === "ready" ? index.sessions : [];
	const listed = sessions.find((each) => each.id === state.sessionId);
	const parentFile = listed?.parentFile;
	const parent = parentFile === undefined ? undefined : sessions.find((each) => each.file === parentFile);
	return (
		<>
			<RowHeading>{messages.session}</RowHeading>
			<RowList>
				<ValueRow label={messages.name} value={state.session.name ?? messages.noName} />
				<ValueRow label={messages.id} value={<span className={styles.selectable}>{state.sessionId}</span>} />
				{file === undefined ? (
					<ValueRow label={messages.file} value={messages.notSaved} />
				) : (
					<ValueRow
						control={
							<CopyButton
								copiedLabel={messages.copied}
								density="compact"
								errorLabel={messages.couldntCopy}
								hierarchy="tertiary"
								value={file}
							>
								{messages.copyPath}
							</CopyButton>
						}
						description={<span className={styles.path}>{shortPath(file, info?.home)}</span>}
						label={messages.file}
					/>
				)}
				<ValueRow
					label={messages.folder}
					value={<span className={styles.selectable}>{shortPath(state.cwd, info?.home)}</span>}
				/>
				{gitBranch === undefined ? null : <ValueRow label={messages.branch} value={gitBranch} />}
				{listed === undefined ? null : (
					<ValueRow label={messages.created} value={messages.when(listed.createdAt)} />
				)}
				{parentFile === undefined ? null : parent === undefined ? (
					<ValueRow label={messages.forkedFrom} value={shortPath(parentFile, info?.home)} />
				) : (
					<ValueRow
						href={hrefOf({ screen: "session", session: parent.id })}
						label={messages.forkedFrom}
						value={(parent.name ?? parent.firstMessage ?? messages.untitled).replace(/\s+/g, " ").trim()}
					/>
				)}
			</RowList>
		</>
	);
}

type Warming = Methods["session.cacheWarming"]["result"];

/** How pi keeps the prompt cache warm, asked for as the pane shows and after each run; nothing until it answered. */
function CacheWarming({ session, stats }: { session: string; stats: unknown }) {
	const server = useServer();
	const [warming, setWarming] = useState<Warming>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: the stats change when a run ended, which is when the warmer's state does.
	useEffect(() => {
		let gone = false;
		// Without an answer the group stays away: nothing is said of what isn't known.
		server.call("session.cacheWarming", { session }).then(
			(answer) => (gone ? undefined : setWarming(answer)),
			() => {},
		);
		return () => {
			gone = true;
		};
	}, [server, session, stats]);
	if (warming === undefined) return null;
	const decision = warming.status?.decision;
	// The mode as General's "Cache warming" row names it.
	const modes = settingAt("cacheWarming")?.control;
	const mode =
		modes?.kind === "choice" ? modes.options.find((option) => option.value === warming.mode)?.label : undefined;
	return (
		<>
			<RowHeading>{messages.cacheWarming}</RowHeading>
			<RowList>
				<ValueRow label={messages.mode} value={mode ?? warming.mode} />
				<ValueRow label={messages.status} value={messages.warming(warming.status)} />
				{decision?.economicsAvailable ? (
					<>
						<ValueRow label={messages.missCost} value={messages.money(decision.missCost)} />
						<ValueRow label={messages.warmCost} value={messages.money(decision.warmCost)} />
					</>
				) : null}
			</RowList>
		</>
	);
}

/** The session's tools, folded: each a switch that tells the model about the tool or not, while the session is live. */
function Tools({ session, tools, live }: { session: string; tools: readonly ToolInfo[]; live: boolean }) {
	const server = useServer();
	const [open, setOpen] = useState(false);
	const on = tools.filter((tool) => tool.active);
	const turn = (name: string, active: boolean) => {
		const names = tools.filter((tool) => (tool.name === name ? active : tool.active)).map((tool) => tool.name);
		return server.call("session.setActiveTools", { session, names });
	};
	return (
		<>
			<RowHeading>{messages.tools}</RowHeading>
			<RowList>
				{tools.length === 0 ? (
					<ValueRow label={messages.noTools} />
				) : (
					<FoldRow label={messages.toolsOn(on.length, tools.length)} onToggle={() => setOpen(!open)} open={open} />
				)}
				{open
					? tools.map((tool) => (
							<SwitchRow
								checked={tool.active}
								description={tool.source}
								disabled={!live}
								key={tool.name}
								label={tool.name}
								onChange={(active) => turn(tool.name, active)}
							/>
						))
					: null}
			</RowList>
		</>
	);
}

/** What went wrong as the session started: each line, its detail folded under it. */
function Startup({ diagnostics }: { diagnostics: readonly Diagnostic[] }) {
	const [open, setOpen] = useState<string>();
	if (diagnostics.length === 0) return null;
	return (
		<>
			<RowHeading>{messages.startup}</RowHeading>
			<RowList>
				{diagnostics.map(({ message, detail }) => (
					<StartupLine
						detail={detail}
						key={message}
						message={message}
						onToggle={() => setOpen(open === message ? undefined : message)}
						open={open === message}
					/>
				))}
			</RowList>
		</>
	);
}

function StartupLine(props: { message: string; detail: string | undefined; open: boolean; onToggle: () => void }) {
	const { message, detail } = props;
	if (detail === undefined) return <TextRow empty="" text={message} whole />;
	return (
		<>
			<TextRow empty="" text={message} whole />
			<FoldRow label={messages.details} onToggle={props.onToggle} open={props.open} />
			{props.open ? <TextRow empty="" text={detail} whole /> : null}
		</>
	);
}

definePane({ kind: "info", title: messages.title, icon: InfoIcon, component: InfoPane });
