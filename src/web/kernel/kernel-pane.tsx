// The Kernel pane of a session: the terminal of the process codemode's scripts run in, live. Each script is shown as
// it starts, then what it writes, as a terminal draws it; a line typed there runs as a script in the same process,
// and Ctrl+C stops the script running in the foreground. Above the terminal, while there are any, the background
// tasks with what each is doing and a Cancel; below it, while the process runs, Reset kernel. Before a session's
// first script the empty state takes the terminal's place, and where what the kernel showed couldn't be read, why
// and Retry. The pane stays drawn behind another tab, so its terminal keeps its scrollback.

import { CodeIcon } from "@earendil-works/elanor-icons-react/code";
import { Button, EmptyState, Text } from "@earendil-works/elanor-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { Kernel } from "../../protocol/session.ts";
import { defineSessionBuiltin } from "../builtin/builtin.ts";
import { defineCommand } from "../commands/commands.ts";
import { ConfirmPopover } from "../kit/confirm-popover.tsx";
import { ErrorLine } from "../kit/error-line.tsx";
import { errorText } from "../notices/notices.ts";
import { definePane, type PaneProps } from "../panes/panes.ts";
import { useConversation, useOpenSession } from "../stores/open-sessions.ts";
import pane from "../terminal/pane.module.css";
import { Terminal } from "../terminal/terminal.tsx";
import { useServer } from "../transport/server.ts";
import { useFocusOnward } from "./focus-onward.ts";
import { kernelFeed } from "./kernel-feed.ts";
import styles from "./kernel-pane.module.css";
import { messages } from "./messages.ts";
import { TaskList } from "./task-list.tsx";

/** The pane of `session`: its kernel once the session's host is up. */
function KernelPane({ session }: PaneProps) {
	const { status } = useOpenSession(session);
	const state = useConversation(session, "main");
	if (status === "failed" || status === "stopped") return <Text className={pane.faded}>{messages.notOpen}</Text>;
	// The server's read-only snapshot comes first: no host yet, so no kernel to ask.
	if (state === undefined || !state.live) return <Text className={pane.faded}>{messages.loading}</Text>;
	return <KernelView kernel={state.session.kernel} session={session} />;
}

/** The kernel of a live session: its tasks, its terminal, and Reset kernel. */
export function KernelView({ session, kernel }: { session: string; kernel: Kernel }) {
	const server = useServer();
	// Whether the terminal has anything to show, once its past is known: a kernel that never ran leaves the pane empty.
	const [shown, setShown] = useState<boolean>();
	const [failure, setFailure] = useState<string>();
	const follow = () => kernelFeed(server, session, setShown, (error) => setFailure(errorText(error)));
	// A feed is a terminal: Retry starts a new one.
	const [feed, setFeed] = useState(follow);
	const retry = () => {
		setFailure(undefined);
		setFeed(follow());
	};
	const empty = shown === false && !kernel.running;
	const terminal = useRef<HTMLDivElement>(null);
	// The terminal took the focus its pane was given. Empty, it can't hold it: the pane keeps it.
	useLayoutEffect(() => {
		const held = terminal.current;
		if (empty && held?.contains(document.activeElement))
			held.closest<HTMLElement>("[tabindex]")?.focus({ preventScroll: true });
	}, [empty]);
	return (
		<section className={pane.pane} data-kernel-pane="">
			<TaskList session={session} tasks={kernel.tasks} />
			{failure === undefined ? (
				<div className={pane.body}>
					<div className={pane.terminal} data-kernel-terminal="" inert={empty} ref={terminal}>
						<Terminal feed={feed} label={messages.terminal} />
					</div>
					{empty ? <Empty /> : null}
				</div>
			) : (
				<div className={styles.failed} data-kernel-failed="">
					<ErrorLine text={messages.couldntShow(failure)} />
					<Button hierarchy="secondary" onClick={retry}>
						{messages.retry}
					</Button>
				</div>
			)}
			{kernel.running ? <Reset session={session} /> : null}
		</section>
	);
}

/** Reset kernel, below the terminal while the process runs: it leaves with the process, and the focus goes on. */
function Reset({ session }: { session: string }) {
	const server = useServer();
	const foot = useRef<HTMLDivElement>(null);
	useFocusOnward(foot);
	return (
		<div className={styles.foot} ref={foot}>
			<ConfirmPopover
				act={messages.resetAct}
				onConfirm={() => server.call("session.kernelReset", { session })}
				text={messages.resetText}
				title={messages.resetTitle}
				trigger={
					<Button data-kernel-reset="" density="compact" hierarchy="tertiary">
						{messages.reset}
					</Button>
				}
			/>
		</div>
	);
}

/** The pane before the session's first script: what it says where the terminal would be. */
function Empty() {
	return (
		<div className={`${pane.empty} ${styles.empty}`}>
			<EmptyState.Root className={pane.emptyState} data-kernel-empty="">
				<EmptyState.Illustration className={pane.emptyIcon}>
					<CodeIcon aria-hidden />
				</EmptyState.Illustration>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Description className={pane.emptyWords}>{messages.empty}</EmptyState.Description>
					</EmptyState.Copy>
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

/** Open kernel: the session's Kernel pane, shown. The pane never opens by itself. */
export const OpenKernel = defineCommand({ id: "kernel.open", title: messages.open, icon: CodeIcon });

// Handled while a session shows, its Kernel pane open or not.
defineSessionBuiltin({ command: OpenKernel, run: ({ panes }) => panes.open("kernel") });

definePane({ kind: "kernel", title: messages.title, icon: CodeIcon, component: KernelPane, keepMounted: true });
