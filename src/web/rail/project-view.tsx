// One project of the rail: its line (a fold over the whole line, the folder's short name, its full path as the
// line's tooltip; at its end the mark of what its sessions want while it is folded, and New on a hover), then its
// sessions' rows and "Show more" while more wait. Recent is drawn the same but for a clock in the fold's place (the
// chevron takes it on a hover) and no New: it is no folder.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { HistoryIcon } from "@earendil-works/elanor-icons-react/history";
import { KeyboardArrowDownIcon } from "@earendil-works/elanor-icons-react/keyboard-arrow-down";
import { Button, ButtonLink } from "@earendil-works/elanor-react";
import { type CSSProperties, memo } from "react";
import { hrefOf } from "../app/router.ts";
import type { Menu } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import styles from "./rail.module.css";
import { type RailProject, RECENT } from "./rail-model.ts";
import type { SessionActions } from "./session-actions.ts";
import { SessionMark } from "./session-mark.tsx";
import { type RowAct, SessionRow } from "./session-row.tsx";

/** A project and its rows. `acting` is the row act in progress anywhere in the rail. */
export const ProjectView = memo(function ProjectView({
	project,
	acting,
	onActEnd,
	fold,
	showMore,
	actions,
	menu,
}: {
	project: RailProject;
	acting: { row: string; act: RowAct } | undefined;
	onActEnd: () => void;
	fold: (cwd: string, folded: boolean) => void;
	showMore: (cwd: string) => void;
	actions: SessionActions;
	menu: ReturnType<typeof Menu.createHandle>;
}) {
	const { cwd, name, folded } = project;
	const recent = cwd === RECENT;
	return (
		<li className={styles.project} data-rail-project={cwd} data-recent={recent ? "" : undefined}>
			<div className={styles.line} title={recent ? undefined : cwd}>
				<Button
					aria-expanded={!folded}
					aria-label={folded ? messages.expand(name) : messages.collapse(name)}
					className={styles.fold}
					hierarchy="tertiary"
					onClick={() => fold(cwd, !folded)}
				>
					<span aria-hidden className={styles.lead}>
						{recent ? <HistoryIcon className={styles.clock} /> : null}
						<span className={styles.chevron}>
							<KeyboardArrowDownIcon />
						</span>
					</span>
					<span aria-hidden className={styles.name}>
						{name}
					</span>
				</Button>
				<span className={styles.end}>
					<span className={styles.cell}>
						<span className={styles.status}>
							{folded && project.mark !== "idle" ? <SessionMark status={project.mark} /> : null}
						</span>
						{recent ? null : (
							<span className={styles.reveal}>
								<ButtonLink
									aria-label={messages.newIn(name)}
									className={styles.newHere}
									density="compact"
									hierarchy="tertiary"
									href={hrefOf({ screen: "start", folder: cwd })}
									iconStart={<AddIcon />}
								/>
							</span>
						)}
					</span>
				</span>
			</div>
			{folded ? null : (
				<ul className={styles.level}>
					{project.rows.map((row) => (
						<SessionRow
							act={acting?.row === row.key ? acting.act : undefined}
							actions={actions}
							key={row.key}
							menu={menu}
							onActEnd={onActEnd}
							row={row}
						/>
					))}
					{project.more === 0 ? null : (
						<li style={{ "--rail-depth": 1 } as CSSProperties}>
							<Button
								className={styles.below}
								density="compact"
								hierarchy="tertiary"
								onClick={() => showMore(cwd)}
							>
								{messages.showMore}
							</Button>
						</li>
					)}
				</ul>
			)}
		</li>
	);
});
