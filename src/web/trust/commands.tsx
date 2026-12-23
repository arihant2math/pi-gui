// Project trust in a session: the command "Trust this folder…" (pi's `/trust`), and in the composer's footer a quiet
// word while the session's folder has pi resources of its own that don't load because it isn't trusted.

import { Button } from "@earendil-works/elanor-react";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { openMenu } from "../commands/menu-store.ts";
import type { FooterItemProps } from "../conversation/composer/footer-items.ts";
import {
	type ConversationHandlersProps,
	defineConversationHandlers,
	defineFooterItem,
	useConversationPlace,
} from "../conversation/index.ts";
import { Popover } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import styles from "./trust-notice.module.css";
import { trustPage } from "./trust-page.tsx";

/** Trust this folder…: save whether the conversation's folder is trusted. */
export const TrustFolder = defineCommand({
	id: "trust-folder",
	title: messages.command,
	searchTerms: ["Project trust"],
});

function TrustCommands(_: ConversationHandlersProps) {
	const { cwd } = useConversationPlace();
	useCommand(TrustFolder, () => openMenu(trustPage(cwd)));
	return null;
}

defineConversationHandlers(TrustCommands);

/** The footer's word while the folder isn't trusted, opening what that means and the command. */
function TrustNotice({ state }: FooterItemProps) {
	if (!state.live || state.session.projectTrusted) return null;
	return (
		<Popover.Root>
			<Popover.Trigger
				render={<Button className={styles.word} data-trust-notice="" density="compact" hierarchy="tertiary" />}
			>
				{messages.notTrusted}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side="top" sideOffset={4}>
					<Popover.Popup className={styles.popup}>
						<Popover.Title className={styles.title}>{messages.notTrustedName}</Popover.Title>
						<p className={styles.text}>{messages.notTrustedText}</p>
						<Popover.Close
							render={
								<Button
									density="compact"
									hierarchy="secondary"
									onClick={() => openMenu(trustPage(state.cwd))}
								/>
							}
						>
							{messages.command}
						</Popover.Close>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

defineFooterItem({ id: "trust", side: "start", order: 90, component: TrustNotice });
