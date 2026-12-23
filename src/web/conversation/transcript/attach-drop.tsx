// A conversation's view as a drop zone for pictures. A drop on the composer's field is Elanor's own (it takes it
// first). The scrim takes no pointer: the drag's events reach what is under it, and leaving the view is a leave whose
// next element is outside it. From Pi Roam's plugins/transcript/attach-drop.tsx, without dropped mentions.

import { UploadFileIcon } from "@earendil-works/elanor-icons-react/upload-file";
import { type DragEvent, type ReactNode, type RefObject, useState } from "react";
import type { ComposerHandle } from "../conversation-place.ts";
import styles from "./attach-drop.module.css";
import { messages } from "./messages.ts";

/** Whether the drag carries files a composer is there to take. */
function takes(event: DragEvent, composer: ComposerHandle | null): boolean {
	return composer !== null && event.dataTransfer.types.includes("Files");
}

/** `children` as a drop zone: files dropped anywhere on them are attached through the composer `to`. */
export function AttachDrop({
	to,
	children,
}: {
	readonly to: RefObject<ComposerHandle | null>;
	readonly children: ReactNode;
}) {
	const [over, setOver] = useState(false);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a drop zone for the pointer; Attach is the keyboard's way.
		<div
			className={styles.zone}
			onDragLeave={(event) => {
				// Leaving the zone itself, not crossing its children.
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
			}}
			onDragOver={(event) => {
				const taken = takes(event, to.current);
				setOver(taken);
				if (!taken) return;
				event.preventDefault();
				event.dataTransfer.dropEffect = "copy";
			}}
			onDrop={(event) => {
				setOver(false);
				if (event.defaultPrevented || !takes(event, to.current)) return;
				event.preventDefault();
				to.current?.attach([...event.dataTransfer.files]);
			}}
		>
			{children}
			<div aria-hidden="true" className={styles.scrim} data-shown={over ? "" : undefined}>
				<div className={styles.outline}>
					<UploadFileIcon />
					<span>{messages.dropToAttach}</span>
				</div>
			</div>
		</div>
	);
}
