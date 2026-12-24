// The Terminals pane of a session (after Pi Roam's plugins/terminals/terminals-pane.tsx): the shown terminal live,
// beside it the session's terminals once there is more than one (on a phone a switcher at the top), and New. Every
// terminal of the session stays drawn while another shows, so switching back finds its screen and its scrollback as
// they were. A terminal runs the person's shell in the session's folder; one that ended says its exit code under its
// last output and offers to start again in the same folder. With none, the empty state takes the terminal's place.

import { AddIcon } from "@earendil-works/elanor-icons-react/add";
import { TerminalIcon } from "@earendil-works/elanor-icons-react/terminal";
import { Button, EmptyState, Text } from "@earendil-works/elanor-react";
import { memo, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PtyInfo } from "../../protocol/methods.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { useNarrowViewport } from "../kit/viewport.ts";
import { definePane, type PaneProps } from "../panes/panes.ts";
import { useOpenSession } from "../stores/open-sessions.ts";
import { takeNewAsked, useNewAsked } from "./commands.tsx";
import { messages } from "./messages.ts";
import styles from "./pane.module.css";
import type { PaneControls } from "./pane-controls.ts";
import { cellsFor } from "./screen.ts";
import { Terminal, type TerminalFeed } from "./terminal.tsx";
import { TerminalList } from "./terminal-list.tsx";
import { TerminalSwitcher } from "./terminal-switcher.tsx";
import { useTerminals } from "./use-terminals.ts";

/** The pane of `session`. */
function TerminalsPane({ session }: PaneProps) {
	const { cwd } = useOpenSession(session);
	const { terminals, view } = useTerminals(session);
	const narrow = useNarrowViewport();
	const body = useRef<HTMLDivElement>(null);
	// The terminal a person's act just showed takes the keys once it is drawn.
	const focusNext = useRef(false);
	const controls = useMemo<PaneControls>(() => {
		const sized = (folder: string) => {
			focusNext.current = true;
			return terminals.open(folder, cellsFor(body.current!));
		};
		return {
			pending: view.pending,
			open: cwd === undefined ? undefined : () => void sized(cwd),
			show: (id) => {
				// The one that shows already isn't drawn anew: it takes the keys now.
				if (id === view.shown) return void focusShown(body.current);
				focusNext.current = true;
				terminals.show(id);
			},
			focus: () => void focusShown(body.current),
			close: terminals.close,
			remove: terminals.remove,
		};
	}, [terminals, view.pending, view.shown, cwd]);
	const again = (row: PtyInfo) => {
		focusNext.current = true;
		void terminals.open(row.cwd, cellsFor(body.current!)).then((opened) => {
			if (opened) terminals.remove(row.id);
		});
	};
	useAsked(session, view.status === "ready" ? controls.open : undefined);
	useFocusShown(body, focusNext, view.shown);
	if (view.status === "loading") return <Text className={styles.faded}>{messages.loading}</Text>;
	if (view.status === "failed") {
		return (
			<div className={styles.failed}>
				<ErrorLine text={messages.couldntList(view.error)} />
				<Button hierarchy="secondary" onClick={terminals.load}>
					{messages.retry}
				</Button>
			</div>
		);
	}
	const shown = view.rows.find((row) => row.id === view.shown);
	return (
		<section className={styles.pane} data-narrow={narrow ? "" : undefined} data-terminals-pane="">
			{narrow && shown !== undefined ? (
				<TerminalSwitcher controls={controls} rows={view.rows} shown={shown} />
			) : null}
			<div className={styles.work}>
				<div className={styles.main}>
					<ErrorLine text={view.error} />
					<div className={styles.body} ref={body}>
						{shown === undefined ? <EmptyPane controls={controls} /> : null}
						{view.rows.map((row) => (
							<ListedTerminal
								feed={view.feeds.get(row.id)!}
								key={row.id}
								row={row}
								shown={row.id === view.shown}
							/>
						))}
					</div>
					{shown?.exited === undefined ? null : (
						<div className={styles.ended} data-terminals-ended={shown.id}>
							<Text className={styles.state} role="status">
								{messages.exited(shown.exited)}
							</Text>
							<Button
								className={styles.action}
								data-terminals-again=""
								density="compact"
								disabled={view.pending}
								hierarchy="tertiary"
								onClick={() => again(shown)}
							>
								{messages.startAgain}
							</Button>
						</div>
					)}
				</div>
				{narrow || shown === undefined ? null : <TerminalList controls={controls} rows={view.rows} shown={shown} />}
			</div>
		</section>
	);
}

/**
 * One of the session's terminals, drawn where the shown one shows and hidden while another does. It types into its
 * shell unless that had ended when it was first drawn: one that ends while it shows keeps its screen as it is.
 */
const ListedTerminal = memo(function ListedTerminal({
	row,
	feed,
	shown,
}: {
	readonly row: PtyInfo;
	readonly feed: TerminalFeed;
	readonly shown: boolean;
}) {
	const [readOnly] = useState(row.exited !== undefined);
	return (
		<div className={styles.terminal} data-terminals-terminal={row.id} hidden={!shown}>
			<Terminal feed={feed} label={messages.terminal(row.number)} readOnly={readOnly} />
		</div>
	);
});

/** The pane without a terminal: what it says where the terminal would be, and New terminal. */
function EmptyPane({ controls }: { readonly controls: PaneControls }) {
	return (
		<div className={styles.empty}>
			<EmptyState.Root className={styles.emptyState} data-terminals-empty="">
				<EmptyState.Illustration className={styles.emptyIcon}>
					<TerminalIcon aria-hidden />
				</EmptyState.Illustration>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Description className={styles.emptyWords}>{messages.empty}</EmptyState.Description>
					</EmptyState.Copy>
					<EmptyState.Actions className={styles.emptyActions}>
						<Button
							data-terminals-new=""
							disabled={controls.open === undefined}
							hierarchy="secondary"
							iconStart={<AddIcon />}
							onClick={controls.open}
							pending={controls.pending}
						>
							{messages.newTerminal}
						</Button>
					</EmptyState.Actions>
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

/** Opens the terminal New terminal asked for from elsewhere in the session (`commands.tsx`), once the pane can. */
function useAsked(session: string, open: (() => void) | undefined): void {
	const asked = useNewAsked(session);
	useEffect(() => {
		if (!asked || open === undefined) return;
		takeNewAsked(session);
		open();
	}, [session, asked, open]);
}

/** Gives the keys to the terminal that shows in `body`; whether one does. */
function focusShown(body: HTMLElement | null): boolean {
	const field = body?.querySelector<HTMLElement>(":scope > :not([hidden]) [data-terminal-input]");
	field?.focus({ preventScroll: true });
	return field != null;
}

/** Gives the keys to the terminal `shown` once it is drawn, after a person's act showed it (`wanted`). */
function useFocusShown(
	body: RefObject<HTMLElement | null>,
	wanted: RefObject<boolean>,
	shown: string | undefined,
): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: another terminal shown is what moves the focus.
	useLayoutEffect(() => {
		if (wanted.current && focusShown(body.current)) wanted.current = false;
	}, [body, wanted, shown]);
}

definePane({
	kind: "terminal",
	title: messages.title,
	icon: TerminalIcon,
	component: TerminalsPane,
	keepMounted: true,
});
