// pi's `/export`: the session written as HTML, or as JSONL to a path ending in `.jsonl`. Typed with a path it writes
// there; from the command menu a page asks for the format or the path. It says where the file went, with its path to
// copy and, for HTML, a way to open it.

import { FileExportIcon } from "@earendil-works/elanor-icons-react/file-export";
import { defineCommand } from "../commands/commands.ts";
import { MenuResult } from "../commands/menu-parts.tsx";
import { type MenuPageProps, openMenu } from "../commands/menu-store.ts";
import { messages as noticeMessages } from "../notices/messages.ts";
import { errorText, notify } from "../notices/notices.ts";
import { shortPath } from "../stores/info.ts";
import { defineSessionBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import { pathArgument, pathField } from "./paths.ts";
import type { SessionWorld } from "./world.ts";

const Export = defineCommand({
	id: "export-session",
	title: messages.exportSession,
	icon: FileExportIcon,
	searchTerms: ["Save as HTML", "JSONL"],
});

type Format = "html" | "jsonl";

/** Writes the session to `path` (pi's own place for it when none) and says where it went. */
async function exportTo(world: SessionWorld, format: Format, path: string | undefined): Promise<void> {
	const { server, session } = world;
	const written = await server.call("session.export", { session, format, path });
	notify("info", messages.exported(shortPath(written.path, world.home())), {
		actions: [
			{ label: messages.copyPath, done: messages.done, run: () => navigator.clipboard.writeText(written.path) },
			...(format === "html"
				? [{ label: messages.open, run: () => server.call("fs.open", { path: written.path }) }]
				: []),
		],
	});
}

const formatOf = (path: string): Format => (path.endsWith(".jsonl") ? "jsonl" : "html");

/** The page that asks how to export: the two formats, or the path typed. */
function exportPage(world: SessionWorld) {
	return function ExportPage({ query, close }: MenuPageProps) {
		const path = pathField(query, world.home());
		const pick = (format: Format, to: string | undefined) => () => {
			close();
			exportTo(world, format, to).catch((error) =>
				notify("error", noticeMessages.failed(messages.exportSession, errorText(error))),
			);
		};
		if (path !== undefined)
			return (
				<MenuResult
					icon={FileExportIcon}
					onPick={pick(formatOf(path), path)}
					title={messages.exportTo(shortPath(path, world.home()))}
					value="path"
				/>
			);
		return (
			<>
				<MenuResult
					icon={FileExportIcon}
					onPick={pick("html", undefined)}
					title={messages.exportHtml}
					value="html"
				/>
				<MenuResult
					icon={FileExportIcon}
					onPick={pick("jsonl", undefined)}
					title={messages.exportJsonl}
					value="jsonl"
				/>
			</>
		);
	};
}

defineSessionBuiltin({
	command: Export,
	slash: { name: "export", description: messages.exportSlash, argumentHint: "[path]" },
	offered: (world) => world.state()?.live === true,
	run: (world, args) => {
		if (args === undefined) {
			const page = {
				title: messages.exportChip,
				placeholder: messages.exportPlaceholder,
				component: exportPage(world),
			};
			return openMenu(page);
		}
		// Typed, it exports at once, as in pi: to the path, or as HTML to pi's own place for it.
		const path = pathArgument(args, world.home());
		return exportTo(world, path === undefined ? "html" : formatOf(path), path);
	},
});
