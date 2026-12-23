// What the tree does for a session while its conversation shows, drawing nothing: it publishes the session's hold
// (`hold.ts`), handles the session's commands (Show session tree, Fork…, Clone session, Compact context…) wherever
// the focus is, runs pi's double Escape in the empty composer, and gives a session a fork just made the message it
// was forked before. Its slash commands (`/tree`, `/fork`, `/clone`, `/compact [instructions]`) are declared here too.

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useRouter } from "../app/router.ts";
import { useCommand } from "../commands/commands.ts";
import { openMenu } from "../commands/menu-store.ts";
import { ScopeContext } from "../commands/scope.ts";
import {
	type ConversationHandlersProps,
	defineConversationHandlers,
	defineSlashCommand,
	useConversationPlace,
} from "../conversation/index.ts";
import { usePanes } from "../panes/panes.ts";
import { useServer } from "../transport/server.ts";
import { clone, compact, takeDraft } from "./acts.ts";
import { CloneSession, CompactContext, ForkSession, ShowTree } from "./commands.ts";
import { focusTree } from "./focus.ts";
import { holdOf, publishHold, type TreeHold } from "./hold.ts";
import { messages } from "./messages.ts";
import { compactPage } from "./pages/compact-page.tsx";
import { forkPage } from "./pages/fork-page.tsx";
import { TREE_DEFAULTS, useTreeSettings } from "./settings.ts";

/** How close two presses of Escape are to count as one double press, as in pi. */
const DOUBLE_ESCAPE_MS = 500;

/** Opens the Tree pane of `hold`'s session and gives it the keyboard. */
function showTree(hold: TreeHold): void {
	hold.panes.open("tree");
	focusTree(hold.session);
}

/** Copies the session; an extension's refusal is said as a failure, where the command was given. */
async function cloneOrSay(hold: TreeHold): Promise<void> {
	if (!(await clone(hold))) throw new Error(messages.forkRefused);
}

/** The session's commands are the page's while it shows: handled from any pane, not only the conversation's. */
function TreeHandlers({ state }: ConversationHandlersProps) {
	const { conversation } = useConversationPlace();
	// The tree is the main conversation's: a side chat and a subagent have none to move in.
	if (conversation !== "main") return null;
	return (
		<ScopeContext value={undefined}>
			<Handlers state={state} />
		</ScopeContext>
	);
}

function Handlers({ state }: ConversationHandlersProps) {
	const { session, composer, emptyEscape } = useConversationPlace();
	const server = useServer();
	const router = useRouter();
	const panes = usePanes();
	const settings = useTreeSettings(state.cwd);
	const latest = useRef({ state, settings });
	useLayoutEffect(() => {
		latest.current = { state, settings };
	});
	const hold = useMemo<TreeHold>(
		() => ({
			session,
			server,
			router,
			panes,
			composer,
			state: () => latest.current.state,
			settings: () => latest.current.settings ?? TREE_DEFAULTS,
		}),
		[session, server, router, panes, composer],
	);
	useLayoutEffect(() => publishHold(hold), [hold]);

	// A session a fork just made starts with the message it was forked before.
	useEffect(() => {
		const text = takeDraft(session);
		if (text !== undefined) composer.current?.offer(text);
	}, [session, composer]);

	// pi's double Escape in the empty composer: its tree, its fork picker, or nothing, as `doubleEscapeAction` says.
	useLayoutEffect(() => {
		let last = 0;
		emptyEscape.current = () => {
			const action = hold.settings().doubleEscape;
			if (action === "none") return;
			const now = Date.now();
			if (now - last >= DOUBLE_ESCAPE_MS) {
				last = now;
				return;
			}
			last = 0;
			if (action === "tree") showTree(hold);
			// After this press is over: the menu closes on Escape, and would take the one that opened it.
			else setTimeout(() => openMenu(forkPage(hold)));
		};
		return () => {
			emptyEscape.current = null;
		};
	}, [hold, emptyEscape]);

	const { live, leafId } = state;
	useCommand(ShowTree, () => showTree(hold));
	useCommand(ForkSession, live ? () => openMenu(forkPage(hold)) : undefined);
	useCommand(CloneSession, live && leafId !== null ? () => cloneOrSay(hold) : undefined);
	useCommand(CompactContext, live ? () => openMenu(compactPage(hold)) : undefined);
	return null;
}

/** The hold of the session a slash command was typed in. */
function typedIn(session: string): TreeHold {
	const hold = holdOf(session);
	if (hold === undefined) throw new Error(messages.notLive);
	return hold;
}

defineConversationHandlers(TreeHandlers);

defineSlashCommand({
	name: "tree",
	description: messages.slashTree,
	run: (_args, { session }) => showTree(typedIn(session)),
});

defineSlashCommand({
	name: "fork",
	description: messages.slashFork,
	run: (_args, { session }) => openMenu(forkPage(typedIn(session))),
});

defineSlashCommand({
	name: "clone",
	description: messages.slashClone,
	run: (_args, { session }) => cloneOrSay(typedIn(session)),
});

defineSlashCommand({
	name: "compact",
	description: messages.slashCompact,
	argumentHint: messages.compactHint,
	run: (args, { session }) => compact(typedIn(session), args),
});
