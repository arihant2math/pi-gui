// The thread list, the rail's other form (after T3 Code's sidebar): every project's sessions in one list, or one
// project's. An active session is a card, two lines in the rail's columns: its project and its status or time, then
// its name. The settled ones stand below under one fold, a line each. What wants the person is in the primary colour,
// the rest a step back.

import { CallSplitIcon } from "@earendil-works/elanor-icons-react/call-split";
import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { FolderIcon } from "@earendil-works/elanor-icons-react/folder";
import { KeyboardArrowDownIcon } from "@earendil-works/elanor-icons-react/keyboard-arrow-down";
import { MoreHorizIcon } from "@earendil-works/elanor-icons-react/more-horiz";
import { Button, IconButton, SideNavigation } from "@earendil-works/elanor-react";
import { type CSSProperties, memo, useRef } from "react";
import { hrefOf } from "../app/router.ts";
import { Menu } from "../kit/overlays.ts";
import { TimeAgo } from "../kit/time-ago.ts";
import { messages } from "./messages.ts";
import styles from "./rail.module.css";
import type { RailMark, RailSession } from "./rail-model.ts";
import { RenameField } from "./rail-rename.tsx";
import type { SessionActions } from "./session-actions.ts";
import { SessionMark } from "./session-mark.tsx";
import { RowActPopovers, type RowsShared, SessionRow, SettleButton } from "./session-row.tsx";
import card from "./threads.module.css";
import { SETTLED, type Threads } from "./threads-model.ts";

/** The project the list shows, and the menu that narrows it to one: a line under New and Search. */
export function ThreadScope({ threads, onPick }: { threads: Threads; onPick: (cwd: string | null) => void }) {
	const item = (cwd: string | null, name: string) => {
		const chosen = cwd === (threads.scope?.cwd ?? null);
		return (
			<Menu.Item
				aria-checked={chosen}
				endAdornment={chosen ? <CheckIcon /> : undefined}
				key={cwd}
				onClick={() => onPick(cwd)}
				role="menuitemradio"
				title={cwd ?? undefined}
			>
				{name}
			</Menu.Item>
		);
	};
	return (
		<Menu.Root>
			<Menu.Trigger
				render={<Button data-rail-scope="" hierarchy="tertiary" iconStart={<FolderIcon />} />}
				title={threads.scope?.cwd}
			>
				<span className={styles.name}>{threads.scope?.name ?? messages.allProjects}</span>
				<span aria-hidden className={card.scopeEnd}>
					<KeyboardArrowDownIcon />
				</span>
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start">
					<Menu.Popup>
						{item(null, messages.allProjects)}
						<Menu.Separator />
						{threads.projects.map(({ cwd, name }) => item(cwd, name))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** The list's rows: the active cards, then Settled. */
export function ThreadRows({
	threads,
	fold,
	showMore,
	actions,
	shared,
}: {
	threads: Threads;
	fold: (key: string, folded: boolean) => void;
	showMore: (key: string) => void;
	actions: SessionActions;
	shared: RowsShared;
}) {
	const { acting, onActEnd, menu } = shared;
	const { folded, rows, count, more } = threads.settled;
	const row = (each: RailSession) => ({
		act: acting?.row === each.key ? acting.act : undefined,
		actions,
		menu,
		onActEnd,
		row: each,
	});
	return (
		<>
			{threads.active.map((each) => (
				<ThreadCard key={each.key} {...row(each)} />
			))}
			{count === 0 ? null : (
				<li className={card.settled} data-rail-settled="">
					<div className={styles.line}>
						<Button
							aria-expanded={!folded}
							className={styles.fold}
							hierarchy="tertiary"
							onClick={() => fold(SETTLED, !folded)}
						>
							<span aria-hidden className={styles.lead}>
								<span className={styles.chevron}>
									<KeyboardArrowDownIcon />
								</span>
							</span>
							<span className={styles.name}>{messages.settled}</span>
						</Button>
						<span className={styles.end}>
							<span className={styles.meta}>{count}</span>
						</span>
					</div>
					{folded ? null : (
						<ul className={styles.level}>
							{rows.map((each) => (
								<SessionRow key={each.key} {...row(each)} />
							))}
							{more === 0 ? null : (
								<li style={{ "--rail-depth": 1 } as CSSProperties}>
									<Button
										className={styles.below}
										density="compact"
										hierarchy="tertiary"
										onClick={() => showMore(SETTLED)}
									>
										{messages.showMore}
									</Button>
								</li>
							)}
						</ul>
					)}
				</li>
			)}
		</>
	);
}

/** The status words a card says in the time's place. */
const WORDS: Record<Exclude<RailMark, "idle">, string> = {
	working: messages.markWorking,
	waiting: messages.needsYou,
	unread: messages.doneUnread,
	failed: messages.markFailed,
};

/** An active session's card. It takes what a `SessionRow` takes, and its menu's acts happen in it the same way. */
const ThreadCard = memo(function ThreadCard({ row, act, onActEnd, actions, menu }: Parameters<typeof SessionRow>[0]) {
	const line = useRef<HTMLDivElement>(null);
	const name = row.name ?? messages.untitled;
	const { mark } = row;
	const wants = mark === "waiting" || mark === "unread" || mark === "failed";
	return (
		<li>
			<div
				className={`${styles.line} ${card.card}`}
				data-rail-row={row.key}
				data-rail-session={row.id}
				data-wants={wants ? "" : undefined}
				ref={line}
			>
				<div className={card.over}>
					<span className={card.project}>{row.project}</span>
					{row.fork ? <CallSplitIcon aria-label={messages.isFork} /> : null}
					<span className={card.state} data-mark={mark}>
						{mark === "idle" ? (
							<TimeAgo at={row.at} />
						) : (
							<>
								<span aria-hidden className={card.mark}>
									<SessionMark status={mark} />
								</span>
								{WORDS[mark]}
							</>
						)}
					</span>
				</div>
				{act === "rename" ? (
					<RenameField name={name} onEnd={onActEnd} rename={(next) => actions.rename(row.id, next)} />
				) : null}
				<SideNavigation.Link
					active={row.selected}
					className={styles.link}
					hidden={act === "rename"}
					href={hrefOf({ screen: "session", session: row.id })}
					title={`${name}\n${row.project}`}
				>
					<span className={`${styles.name} ${card.name}`} data-rail-name="">
						{name}
					</span>
				</SideNavigation.Link>
				<span className={card.acts}>
					<SettleButton actions={actions} row={row} />
					<Menu.Trigger
						handle={menu}
						payload={row.key}
						render={<IconButton aria-label={messages.more(name)} className={styles.more} density="compact" />}
					>
						<MoreHorizIcon />
					</Menu.Trigger>
				</span>
			</div>
			<RowActPopovers act={act} actions={actions} anchor={line} onActEnd={onActEnd} row={row} />
		</li>
	);
});
