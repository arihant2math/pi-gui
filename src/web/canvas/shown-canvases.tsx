// The canvases a turn showed, under its answer (Pi Roam's item card, plugins/transcript/thing-item.tsx): one Elanor
// `FileCard` each, its title the button that opens the canvas's pane again. A canvas removed since is not offered.
// pi keeps a script's calls' arguments, never their results, so a canvas shown without an id is found by its title.

import { PreviewIcon } from "@earendil-works/elanor-icons-react/preview";
import { FileCard } from "@earendil-works/elanor-react";
import type { Canvas } from "../../protocol/session.ts";
import { stringArg } from "../conversation/tools/call-text.ts";
import type { ToolCardResults } from "../conversation/tools/card.ts";
import { usePanes } from "../panes/panes.ts";
import { messages } from "./messages.ts";
import styles from "./shown-canvases.module.css";
import { useCanvases } from "./use-canvases.ts";

/** The canvases `calls` showed or changed that the session still has, each once, in the order first shown. */
export function ShownCanvases({ calls, place }: ToolCardResults) {
	const canvases = useCanvases(place.session);
	const { open } = usePanes();
	const shown = new Set<Canvas>();
	for (const call of calls) {
		const id = stringArg(call, "id");
		const title = stringArg(call, "title");
		const canvas = canvases?.find((each) => (id === undefined ? each.title === title : each.id === id));
		if (canvas !== undefined) shown.add(canvas);
	}
	if (shown.size === 0) return null;
	return (
		<ul className={styles.shown} aria-label={messages.shown} data-canvas-shown="">
			{[...shown].map((canvas) => (
				<li key={canvas.id}>
					<FileCard.Root className={styles.card}>
						<FileCard.Icon>
							<PreviewIcon />
						</FileCard.Icon>
						<FileCard.Title render={<button type="button" onClick={() => open("canvas", canvas.id)} />}>
							{canvas.title}
						</FileCard.Title>
						<FileCard.Description>{messages.kind(canvas.kind)}</FileCard.Description>
					</FileCard.Root>
				</li>
			))}
		</ul>
	);
}
