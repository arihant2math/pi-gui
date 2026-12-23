// Mounts the built-in commands: makes the world they act through from the page's contexts and handles each one's
// menu command while it is offered. `PageBuiltins` once at the page's root; `SessionBuiltins` once per session
// showing, inside its pane grid, which is where a session's layout can be reached from.

import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { ModelInfo } from "../../protocol/methods.ts";
import { useRouter } from "../app/router.ts";
import { type Command, type CommandHandler, useCommand } from "../commands/commands.ts";
import { usePanes } from "../panes/panes.ts";
import { useInfo } from "../stores/info.ts";
import { useOpenSessions } from "../stores/open-sessions.ts";
import { useServer } from "../transport/server.ts";
import { type Builtin, builtinKey, pageBuiltins, sessionBuiltins } from "./builtin.ts";
import { type PageWorld, type SessionWorld, showWorld } from "./world.ts";

const NO_MODELS: readonly ModelInfo[] = [];

/** The page's world: the same object while the server and the router stay. */
function usePageWorld(): PageWorld {
	const server = useServer();
	const router = useRouter();
	const info = useInfo();
	const home = useRef<string>(undefined);
	useLayoutEffect(() => {
		home.current = info?.home;
	});
	return useMemo(() => ({ server, router, home: () => home.current }), [server, router]);
}

/** Handles the page's own built-in commands. Mount it once. */
export function PageBuiltins() {
	const world = usePageWorld();
	return pageBuiltins().map((builtin) => <Mounted builtin={builtin} key={builtinKey(builtin)} world={world} />);
}

/** Handles the built-in commands of `session` while it shows, and is where its slash commands run. */
export function SessionBuiltins({ session }: { session: string }) {
	const page = usePageWorld();
	const panes = usePanes();
	const open = useOpenSessions();
	const { server } = page;
	const models = useRef(NO_MODELS);
	useEffect(() => {
		// Without the models `/model` completes nothing and takes no name: its failure says so then.
		const read = () =>
			server.call("global.models", null).then(
				(listed) => {
					models.current = listed;
				},
				() => {},
			);
		read();
		return server.on("global.changed", ({ what }) => {
			if (what === "models" || what === "auth") read();
		});
	}, [server]);
	const world = useMemo<SessionWorld>(
		() => ({
			...page,
			session,
			panes,
			state: (conversation = "main") => open.read(session)?.conversations.get(conversation),
			models: () => models.current,
		}),
		[page, session, panes, open],
	);
	useLayoutEffect(() => showWorld(world), [world]);
	// What `offered` reads changes with the session's state, never with a token of an answer.
	useSyncExternalStore(open.subscribe, () => open.read(session)?.conversations.get("main")?.session);
	useSyncExternalStore(open.subscribe, () => open.read(session)?.conversations.get("main")?.leafId);
	return sessionBuiltins().map((builtin) => <Mounted builtin={builtin} key={builtinKey(builtin)} world={world} />);
}

function Mounted<W>({ builtin, world }: { builtin: Builtin<W>; world: W }) {
	const { command, run, view: View } = builtin;
	return (
		<>
			{command === undefined || run === undefined ? null : (
				<Handled command={command} offered={builtin.offered?.(world) ?? true} run={() => run(world, undefined)} />
			)}
			{View === undefined ? null : <View world={world} />}
		</>
	);
}

function Handled({ command, offered, run }: { command: Command; offered: boolean; run: CommandHandler }) {
	useCommand(command, offered ? run : undefined);
	return null;
}
