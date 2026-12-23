// The Kernel pane of a session: the terminal of the process codemode's scripts run in, live. Each script is shown as
// it starts, then what it writes, as a terminal draws it; a line typed there runs as a script in the same process,
// and Ctrl+C stops the script running in the foreground. Above the terminal, while there are any, the background
// tasks with what each is doing and a Cancel; below it, while the process runs, Reset kernel. Before a session's
// first script the empty state takes the terminal's place. The pane stays drawn behind another tab, so its terminal
// keeps its scrollback.

import { CodeIcon } from "@earendil-works/elanor-icons-react/code";
import { Button, EmptyState, Text } from "@earendil-works/elanor-react";
import { useMemo, useState } from "react";
import type { Kernel } from "../../protocol/session.ts";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { ConfirmPopover } from "../kit/confirm-popover.tsx";
import { definePane, type PaneProps, usePanes } from "../panes/panes.ts";
import { useConversation, useOpenSession } from "../stores/open-sessions.ts";
import { Terminal } from "../terminal/terminal.tsx";
import { useServer } from "../transport/server.ts";
import { kernelFeed } from "./kernel-feed.ts";
import styles from "./kernel-pane.module.css";
import { messages } from "./messages.ts";
import { TaskList } from "./task-list.tsx";

/** The pane of `session`: its kernel once the session's host is up. */
function KernelPane({ session }: PaneProps) {
	const { status } = useOpenSession(session);
	const state = useConversation(session, "main");
	if (status === "failed" || status === "stopped") return <Text className={styles.faded}>{messages.notOpen}</Text>;
	// The server's read-only snapshot comes first: no host yet, so no kernel to ask.
	if (state === undefined || !state.live) return <Text className={styles.faded}>{messages.loading}</Text>;
	return <KernelView kernel={state.session.kernel} session={session} />;
}

/** The kernel of a live session: its tasks, its terminal, and Reset kernel. */
export function KernelView({ session, kernel }: { session: string; kernel: Kernel }) {
	const server = useServer();
	// Whether the terminal has anything to show, once its past is known: a kernel that never ran leaves the pane empty.
	const [shown, setShown] = useState<boolean>();
	const feed = useMemo(() => kernelFeed(server, session, setShown), [server, session]);
	const empty = shown === false && !kernel.running;
	return (
		<section className={styles.pane} data-kernel-pane="">
			<TaskList session={session} tasks={kernel.tasks} />
			<div className={styles.body}>
				<div className={styles.terminal} data-kernel-terminal="" inert={empty}>
					<Terminal feed={feed} label={messages.terminal} />
				</div>
				{empty ? <Empty /> : null}
			</div>
			{kernel.running ? (
				<div className={styles.foot}>
					<ConfirmPopover
						act={messages.resetAct}
						onConfirm={() => server.call("session.kernelReset", { session })}
						text={messages.resetText}
						title={messages.resetTitle}
						trigger={
							<Button className={styles.reset} data-kernel-reset="" density="compact" hierarchy="tertiary">
								{messages.reset}
							</Button>
						}
					/>
				</div>
			) : null}
		</section>
	);
}

/** The pane before the session's first script: what it says where the terminal would be. */
function Empty() {
	return (
		<div className={styles.empty}>
			<EmptyState.Root className={styles.emptyState} data-kernel-empty="">
				<EmptyState.Illustration className={styles.emptyIcon}>
					<CodeIcon aria-hidden />
				</EmptyState.Illustration>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Description className={styles.emptyWords}>{messages.empty}</EmptyState.Description>
					</EmptyState.Copy>
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

/** Open kernel: the session's Kernel pane, shown. The pane never opens by itself. */
export const OpenKernel = defineCommand({ id: "kernel.open", title: messages.open, icon: CodeIcon });

/** Handles Open kernel while a session shows, its Kernel pane open or not. */
function KernelCommands() {
	const panes = usePanes();
	useCommand(OpenKernel, () => panes.open("kernel"));
	return null;
}

definePane({
	kind: "kernel",
	title: messages.title,
	icon: CodeIcon,
	component: KernelPane,
	keepMounted: true,
	commands: KernelCommands,
});
