// From Pi Roam (apps/roam/plugins/subagents/agent-list.tsx), without archiving: there is none here. The rows are the
// session's own subagents (`SessionState.subagents`), and a running one has Stop where Pi Roam's had Archive.
//
// The subagents' list, as the summary's popover and the Subagents pane show it: the subagents grouped by what their
// runs came to (failed, running, done; a group alone without its heading), one line a row (what it is for, its type,
// its model where it differs from the session's, how long it runs or when it ended; a failure's reason under a failed
// one), a row's press opening its conversation in a pane, Stop beside a running one. A name filter from nine on.

import { StopIcon } from "@earendil-works/elanor-icons-react/stop";
import { IconButton, Search } from "@earendil-works/elanor-react";
import { memo, type ReactNode, useCallback, useId, useMemo, useState } from "react";
import type { ModelRef, Subagent } from "../../protocol/session.ts";
import { WorkingMark } from "../conversation/index.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { TimeAgo } from "../kit/time-ago.ts";
import { useModelName } from "../models/model-name.ts";
import { errorText } from "../notices/notices.ts";
import { useServer } from "../transport/server.ts";
import styles from "./agent-list.module.css";
import { GROUPS, type Group, grouped, otherModel } from "./agents.ts";
import { Elapsed } from "./elapsed.tsx";
import { messages } from "./messages.ts";

/**
 * How many subagents the list shows before it offers a name filter: about the rows that fit without scrolling in the
 * popover above a laptop's composer; past them a name is quicker to type than to find.
 */
const FILTER_FROM = 8;

/** The heading of each group. */
const GROUP_TITLES = { failed: messages.groupFailed, running: messages.groupRunning, done: messages.groupDone };

/** The list of `subagents`, those of `session`'s main conversation; `model` is the session's, `onOpen` opens a row's. */
export function AgentList(props: {
	readonly session: string;
	readonly subagents: readonly Subagent[];
	readonly model: ModelRef | undefined;
	readonly onOpen: (path: string) => void;
}) {
	const { session, subagents, model, onOpen } = props;
	const server = useServer();
	const [query, setQuery] = useState("");
	const [failure, setFailure] = useState<string>();
	const groups = useMemo(() => grouped(subagents, query), [subagents, query]);
	const stop = useCallback(
		(path: string) => {
			setFailure(undefined);
			server
				.call("session.abort", { session, conversation: `agent:${path}` })
				.catch((error: unknown) => setFailure(messages.couldntStop(errorText(error))));
		},
		[server, session],
	);
	const shown = GROUPS.filter((group) => groups[group].length > 0);
	return (
		<div className={styles.list}>
			{/* Shown while a name is typed too: a filter that filters is never hidden. */}
			{subagents.length > FILTER_FROM || query !== "" ? (
				<Search
					aria-label={messages.filter}
					data-subagents-filter=""
					onValueChange={setQuery}
					placeholder={messages.filter}
					rootClassName={styles.filter}
					value={query}
				/>
			) : null}
			<div className={styles.groups} data-subagents-rows="">
				{shown.length === 0 ? <p className={styles.empty}>{messages.nothingFound}</p> : null}
				{shown.map((group) => (
					<GroupRows alone={shown.length === 1} group={group} key={group}>
						{groups[group].map((agent) => (
							<AgentRow
								agent={agent}
								key={agent.id}
								model={otherModel(agent.model, model)}
								onOpen={onOpen}
								stop={stop}
							/>
						))}
					</GroupRows>
				))}
			</div>
			<ErrorLine text={failure} />
		</div>
	);
}

/** One group's rows under its heading; the list's only group has none. */
function GroupRows({ group, alone, children }: { group: Group; alone: boolean; children: ReactNode }) {
	const title = useId();
	return (
		// A group of the list, not of a form's fields: a `fieldset` would say otherwise.
		// biome-ignore lint/a11y/useSemanticElements: the rows aren't a form's.
		<div
			aria-label={alone ? GROUP_TITLES[group] : undefined}
			aria-labelledby={alone ? undefined : title}
			className={styles.group}
			data-subagents-group={group}
			role="group"
		>
			{alone ? null : (
				<div className={styles.groupHead} id={title}>
					{GROUP_TITLES[group]}
				</div>
			)}
			<ul className={styles.rows}>{children}</ul>
		</div>
	);
}

/**
 * One subagent's row: its press opens it; Stop beside a running one. A memo row: its props are the listed subagent
 * (kept while unchanged), a text and stable functions.
 */
const AgentRow = memo(function AgentRow(props: {
	readonly agent: Subagent;
	/** Its model in words, where it isn't the session's. */
	readonly model: string | undefined;
	readonly onOpen: (path: string) => void;
	readonly stop: (path: string) => void;
}) {
	const { agent, model, onOpen, stop } = props;
	const { id, description, status } = agent;
	const running = status === "running";
	// Its model by the name the picker gives it, once the models are read; until then as the session records it.
	const [provider = "", ...rest] = (agent.model ?? "").split("/");
	const named = useModelName(provider, rest.join("/"));
	const modelWords = named === rest.join("/") ? model : named;
	return (
		<li className={styles.row} data-subagents-row={id} data-subagents-state={status}>
			<button className={styles.open} onClick={() => onOpen(id)} type="button">
				<span className={styles.name}>
					<span className={styles.cut}>{description}</span>
					<span className={styles.kind}>{model === undefined ? agent.type : `${agent.type} · ${modelWords}`}</span>
				</span>
				<span className={styles.when}>
					{running ? <WorkingMark working /> : null}
					{running ? <Elapsed from={agent.startedAt} /> : <TimeAgo at={agent.endedAt ?? agent.startedAt} />}
				</span>
				{/* A failure's reason is the one state worth a line: the group says the rest. */}
				{status === "failed" && agent.error !== undefined ? (
					<span className={styles.why}>{agent.error}</span>
				) : null}
			</button>
			{running ? (
				<span className={styles.rowActions}>
					<IconButton
						aria-label={messages.stopOne(description)}
						data-subagents-stop={id}
						hierarchy="tertiary"
						onClick={() => stop(id)}
						title={messages.stop}
					>
						<StopIcon />
					</IconButton>
				</span>
			) : null}
		</li>
	);
});
