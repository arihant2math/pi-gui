// After Pi Roam's start screen (apps/roam/plugins/coding/start.tsx): one centred block in the conversation's column.
// The heading, the folder as a sentence with Change folder, and the composer, whose footer picks the model and the
// thinking level. Sending makes the session on them, hands it the message as its first input, and goes to it.

import { Button, Heading } from "@earendil-works/elanor-react";
import { useState } from "react";
import type { ImageInput } from "../../protocol/methods.ts";
import { hrefOf, useRouter } from "../app/router.ts";
import { useCommand } from "../commands/commands.ts";
import { openMenu } from "../commands/menu-store.ts";
import { StartComposer } from "../conversation/index.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { errorText } from "../notices/notices.ts";
import { shortPath, useInfo } from "../stores/info.ts";
import { useServer } from "../transport/server.ts";
import { ChangeFolder, folderPage } from "./folder-page.tsx";
import { messages } from "./messages.ts";
import { useStartChoice } from "./start-choice.ts";
import { lastFolder, useStartFolder } from "./start-folder.ts";
import styles from "./start-screen.module.css";

/** The start screen; `folder` is the one the address names. */
export function StartScreen({ folder }: { folder: string | undefined }) {
	const server = useServer();
	const router = useRouter();
	const info = useInfo();
	const start = useStartFolder(folder);
	const { choice, picked } = useStartChoice();
	const [refused, setRefused] = useState<string>();
	useCommand(ChangeFolder, () => openMenu(folderPage));
	const cwd = start.kind === "ready" ? start.cwd : undefined;
	const send = async (text: string, images: ImageInput[]) => {
		if (cwd === undefined) return false;
		setRefused(undefined);
		try {
			const { sessionId } = await server.call("sessions.create", { cwd, ...picked });
			await server.call("session.prompt", { session: sessionId, text, images });
			lastFolder.write(cwd);
			router.go(hrefOf({ screen: "session", session: sessionId }));
			return true;
		} catch (error) {
			setRefused(messages.couldntStart(errorText(error)));
			return false;
		}
	};
	return (
		<div className={styles.screen} data-start="">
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
				{cwd === undefined ? null : <StartComposer choice={choice} cwd={cwd} key={cwd} onSend={send} />}
				<ErrorLine text={refused} />
			</div>
		</div>
	);
}
