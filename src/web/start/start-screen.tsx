// After Pi Roam's start screen (apps/roam/plugins/coding/start.tsx): one centred block in the conversation's column.
// The heading, the folder as a sentence with Change folder, and the composer, whose footer picks the model and the
// thinking level. Sending makes the session on them, hands it the message as its first input, and goes to it
// unless the person went elsewhere meanwhile. A `!` line runs there as the person's own command.

import { Button, Heading } from "@earendil-works/elanor-react";
import { useLayoutEffect, useRef, useState } from "react";
import { hrefOf, useRouter } from "../app/router.ts";
import { useCommand } from "../commands/commands.ts";
import { openMenu } from "../commands/menu-store.ts";
import { type FirstInput, StartComposer, useStartAttached } from "../conversation/index.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { errorText, notify } from "../notices/notices.ts";
import { shortPath, useInfo } from "../stores/info.ts";
import { openAhead, useOpenSessions } from "../stores/open-sessions.ts";
import { CallInterrupted, useServer } from "../transport/server.ts";
import { ChangeFolder, folderPage } from "./folder-page.tsx";
import { messages } from "./messages.ts";
import { useStartChoice } from "./start-choice.ts";
import { lastFolder, useStartFolder } from "./start-folder.ts";
import styles from "./start-screen.module.css";

/** The start screen; `folder` is the one the address names. */
export function StartScreen({ folder }: { folder: string | undefined }) {
	const server = useServer();
	const router = useRouter();
	const open = useOpenSessions();
	const info = useInfo();
	const start = useStartFolder(folder);
	const { choice, picked } = useStartChoice();
	const attached = useStartAttached();
	const [refused, setRefused] = useState<string>();
	const screen = useRef<HTMLDivElement>(null);
	useCommand(ChangeFolder, () => openMenu(folderPage));
	const cwd = start.kind === "ready" ? start.cwd : undefined;
	const chosen = useRef(cwd);
	useLayoutEffect(() => {
		chosen.current = cwd;
		// A refusal is about the folder it was said for: it goes once another is chosen.
		setRefused(undefined);
	}, [cwd]);
	const send = async (first: FirstInput, onStarted: (goingTo: string | undefined) => void) => {
		if (cwd === undefined) return;
		setRefused(undefined);
		const address = () => hrefOf(router.place().route, router.place().settings);
		const sentFrom = address();
		try {
			const { sessionId } = await server.call("sessions.create", { cwd, ...picked });
			if (first.kind === "prompt")
				await server.call("session.prompt", { session: sessionId, text: first.text, images: first.images });
			lastFolder.write(cwd);
			// Starting takes seconds. Who left this screen meanwhile, also for a new one at the same address, or opened
			// the settings over it, stays there: the session is in the rail.
			const stayed = () => screen.current !== null && address() === sentFrom;
			// This field stays until the session's can take its place: a key typed between the two would be lost.
			const letGo = stayed() ? await openAhead(open, sessionId) : undefined;
			const goes = stayed();
			if (first.kind === "bash") {
				// The rail lists a session once it has a message: a command run for who left would be out of their reach.
				if (!goes) {
					letGo?.();
					server.call("sessions.stop", { session: sessionId }).catch(() => {});
					return notify("warning", messages.notRun);
				}
				const { command, excludeFromContext } = first;
				server.call("session.bash", { session: sessionId, command, excludeFromContext }).catch((error) => {
					// The answer comes only as the command ends: whether one goes on without the connection, its session shows.
					if (!(error instanceof CallInterrupted)) notify("error", messages.couldntRun(errorText(error)));
				});
			}
			onStarted(goes ? sessionId : undefined);
			if (goes) router.go(hrefOf({ screen: "session", session: sessionId }));
			// Once the session's screen is drawn, which follows it from then on.
			if (letGo !== undefined) setTimeout(letGo);
		} catch (error) {
			const why = messages.couldntStart(errorText(error));
			// Starting takes seconds: who left this screen meanwhile would not see its line, and under another folder it
			// would read as that one's.
			if (screen.current === null || chosen.current !== cwd) notify("error", why);
			else setRefused(why);
		}
	};
	return (
		<div className={styles.screen} data-start="" ref={screen}>
			<div className={styles.column}>
				<Heading className={styles.heading} level={1} size={4}>
					{messages.heading}
				</Heading>
				<p className={styles.where}>
					{cwd === undefined ? null : (
						<>
							{messages.workIn}{" "}
							<span className={styles.path} title={cwd}>
								{shortPath(cwd, info?.home)}
							</span>
						</>
					)}
					{start.kind === "none" ? messages.couldntFindFolder : null}
					{start.kind === "loading" ? null : (
						<Button
							className={styles.change}
							density="compact"
							hierarchy="tertiary"
							onClick={() => openMenu(folderPage)}
						>
							{messages.changeFolder}
						</Button>
					)}
				</p>
				{cwd === undefined ? null : (
					<StartComposer attached={attached} choice={choice} cwd={cwd} key={cwd} onSend={send} />
				)}
				<ErrorLine text={refused} />
			</div>
		</div>
	);
}
