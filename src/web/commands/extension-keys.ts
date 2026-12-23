// The keys the extensions of the session on screen bound (`state.shortcuts`): a press of one that no command claims is
// passed to the session's host, which runs the extension's handler with what the composer holds, as pi's editor does.

import { useEffect } from "react";
import { toText } from "../conversation/composer/chips.tsx";
import { conversationDraft } from "../conversation/composer/draft.ts";
import { errorText, notify } from "../notices/notices.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useServer } from "../transport/server.ts";
import { onUnclaimedKey } from "./key-dispatch.ts";
import { appleDevice, stepMatches } from "./key-events.ts";
import { isPlainStep, parseKey } from "./key-names.ts";

/** Runs the extension shortcuts of `session` while it shows. Mount it once per session screen. */
export function ExtensionKeys({ session }: { session: string }): null {
	const server = useServer();
	const sessions = useOpenSessions();
	useEffect(() => {
		onUnclaimedKey((pressed, typing) => {
			const shortcuts = sessions.read(session)?.conversations.get("main")?.session.shortcuts ?? [];
			const bound = shortcuts.find(({ key }) => {
				const parsed = parseKey(key);
				if (parsed.kind !== "key" || (typing && isPlainStep(parsed.steps[0]))) return false;
				return parsed.steps.length === 1 && stepMatches(parsed.steps[0], pressed, appleDevice());
			});
			if (bound === undefined) return false;
			const draft = toText(conversationDraft(session, "main").read());
			server
				.call("session.shortcut", { session, key: bound.key, draft })
				.catch((error: unknown) => notify("error", errorText(error)));
			return true;
		});
		return () => onUnclaimedKey(undefined);
	}, [server, sessions, session]);
	return null;
}
