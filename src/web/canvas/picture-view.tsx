// An `image` canvas: the picture fitted into its pane; a press opens it in Elanor's viewer. Its data comes from the
// host on demand (a picture shown by path is read from its file then), so the view has a wait and a failure.

import { Button, ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import { useEffect, useState } from "react";
import { ErrorLine } from "../kit/error-line.tsx";
import { errorText } from "../notices/notices.ts";
import { useServer } from "../transport/server.ts";
import styles from "./canvas-pane.module.css";
import { messages } from "./messages.ts";

type Picture = { status: "loading" } | { status: "failed"; why: string } | { status: "ready"; item: ImageViewerItem };

const LOADING: Picture = { status: "loading" };

/** The longer side, in px, of a drawing without a size of its own: larger than a pane, which it is then fitted into. */
const UNSIZED_SIDE = 2048;

/**
 * The size of `image`, loaded from `data`. An SVG with a `viewBox` but no width and height has only a ratio, which a
 * layout draws 0 px wide and `naturalWidth` calls 150 px: that one is given a size, in its ratio.
 */
function pictureSize(image: HTMLImageElement, mimeType: string, data: string): { width: number; height: number } {
	const own = { width: image.naturalWidth, height: image.naturalHeight };
	if (mimeType !== "image/svg+xml") return own;
	const text = new TextDecoder().decode(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)));
	const svg = new DOMParser().parseFromString(text, mimeType).documentElement;
	if (!(svg instanceof SVGSVGElement)) return own;
	// A missing width or height reads as 100%.
	const sized = [svg.width, svg.height].some(
		({ baseVal }) => baseVal.unitType !== SVGLength.SVG_LENGTHTYPE_PERCENTAGE,
	);
	const box = svg.viewBox.baseVal;
	if (sized || !box?.width || !box.height) return own;
	const scale = UNSIZED_SIDE / Math.max(box.width, box.height);
	return { width: box.width * scale, height: box.height * scale };
}

/** The picture of canvas `id` of `session` as it is at `updatedAt`, called `title`. */
export function PictureView({
	session,
	id,
	title,
	updatedAt,
}: {
	session: string;
	id: string;
	title: string;
	updatedAt: number;
}) {
	const server = useServer();
	const [picture, setPicture] = useState(LOADING);
	const [attempt, setAttempt] = useState(0);
	const [viewer] = useState(() => ImageViewer.createHandle());
	// biome-ignore lint/correctness/useExhaustiveDependencies: a changed canvas, and Retry, ask for the picture again.
	useEffect(() => {
		let current = true;
		setPicture(LOADING);
		const failed = (why: string) => current && setPicture({ status: "failed", why });
		server.call("session.canvasImage", { session, id }).then(
			({ mimeType, data }) => {
				const src = `data:${mimeType};base64,${data}`;
				const image = new Image();
				image.onload = () => {
					const item = { src, alt: title, ...pictureSize(image, mimeType, data) };
					if (current) setPicture({ status: "ready", item });
				};
				image.onerror = () => failed(messages.couldntLoadPicture());
				image.src = src;
			},
			(error: unknown) => failed(messages.couldntLoadPicture(errorText(error))),
		);
		return () => {
			current = false;
		};
	}, [server, session, id, updatedAt, attempt]);
	if (picture.status === "loading") return <output aria-busy="true" aria-label={messages.loadingPicture} />;
	if (picture.status === "failed") {
		return (
			<div className={styles.words}>
				<ErrorLine text={picture.why} />
				<Button hierarchy="secondary" onClick={() => setAttempt(attempt + 1)}>
					{messages.retry}
				</Button>
			</div>
		);
	}
	return (
		<div className={styles.picture} data-canvas-picture="">
			<ImageViewer.Trigger
				aria-label={messages.viewPicture(title)}
				className={styles.pictureButton}
				handle={viewer}
				index={0}
				pictures={[picture.item]}
			>
				<img alt={title} src={picture.item.src} width={picture.item.width} />
			</ImageViewer.Trigger>
			<ImageViewer.Root handle={viewer}>
				<ImageViewer.Popup label={() => title} zoom={{}}>
					<ImageViewer.Picture />
					<ImageViewer.Actions aria-label={title}>
						<ImageViewer.Download aria-label={messages.pictureDownload} />
					</ImageViewer.Actions>
					<ImageViewer.Close aria-label={messages.pictureClose} />
				</ImageViewer.Popup>
			</ImageViewer.Root>
		</div>
	);
}
