// A message's or a result's pictures in Elanor's `ImageGrid`, opening in one `ImageViewer` per view. After Pi Roam's
// plugins/transcript/rows/images.tsx and picture-viewer.tsx; the pictures here are plain URLs the server serves.

import { ImageGrid, ImageViewer, type ImageViewerHandle, type ImageViewerItem } from "@earendil-works/elanor-react";
import type { ImageContent } from "@earendil-works/pi-ai";
import { createContext, memo, type ReactNode, use, useEffect, useMemo, useState } from "react";
import type { WireImage } from "../../../protocol/session.ts";
import { messages } from "./messages.ts";
import styles from "./pictures.module.css";

/** At most this many thumbnails; the rest are counted on the last and reached in the viewer. */
const CELLS = 4;

const ViewerContext = createContext<ImageViewerHandle | undefined>(undefined);

/** The address of `image`: its blob at the server, or its own data where it still carries them. */
export function pictureUrl(session: string, image: ImageContent | WireImage): string {
	if (image.data !== "") return `data:${image.mimeType};base64,${image.data}`;
	// A blob's name comes from a session file: whatever it says, it names something at this server.
	return `/blob/${encodeURIComponent(session)}/${encodeURIComponent("blob" in image ? image.blob : "")}`;
}

/** One picture viewer for the pictures drawn below it, outside any row: a row the list lets go takes none with it. */
export function PictureViewer({ children }: { readonly children: ReactNode }) {
	const [handle] = useState(() => ImageViewer.createHandle());
	return (
		<ViewerContext value={handle}>
			{children}
			<ImageViewer.Root handle={handle}>
				<ImageViewer.Popup label={(index, count) => messages.imageOf(index + 1, count)} zoom={{}}>
					<ImageViewer.Picture />
					<ImageViewer.Count className={styles.count}>
						{(index, count) => messages.pictureCount(index + 1, count)}
					</ImageViewer.Count>
					<ImageViewer.Actions aria-label={messages.pictureActions}>
						<ImageViewer.Download aria-label={messages.pictureDownload} />
					</ImageViewer.Actions>
					<ImageViewer.Close aria-label={messages.pictureClose} />
					<ImageViewer.Previous aria-label={messages.picturePrevious} />
					<ImageViewer.Next aria-label={messages.pictureNext} />
				</ImageViewer.Popup>
			</ImageViewer.Root>
		</ViewerContext>
	);
}

/** Each address's picture size once it loaded; `undefined` while one is still on its way. A failed one is left out. */
function usePictureItems(urls: readonly string[]): readonly ImageViewerItem[] | undefined {
	const [sizes, setSizes] = useState<ReadonlyMap<string, { width: number; height: number } | null>>(new Map());
	useEffect(() => {
		let current = true;
		for (const url of urls) {
			const image = new Image();
			const settle = (size: { width: number; height: number } | null) => {
				if (current) setSizes((before) => new Map(before).set(url, size));
			};
			image.onload = () => settle({ width: image.naturalWidth, height: image.naturalHeight });
			image.onerror = () => settle(null);
			image.src = url;
		}
		return () => {
			current = false;
		};
	}, [urls]);
	return useMemo(() => {
		if (urls.some((url) => !sizes.has(url))) return undefined;
		return urls.flatMap((url, index) => {
			const size = sizes.get(url);
			return size ? [{ src: url, alt: messages.imageOf(index + 1, urls.length), ...size }] : [];
		});
	}, [urls, sizes]);
}

/** `images` as thumbnails; a press opens the view's picture viewer on all of them. Nothing for no images. */
export const Pictures = memo(function Pictures(props: {
	readonly images: readonly (ImageContent | WireImage)[];
	readonly session: string;
}) {
	const { images, session } = props;
	const viewer = use(ViewerContext);
	const urls = useMemo(() => images.map((image) => pictureUrl(session, image)), [images, session]);
	const items = usePictureItems(urls);
	if (images.length === 0) return null;
	const shown = urls.slice(0, CELLS);
	const more = urls.length - shown.length;
	return (
		<ImageGrid.Root>
			{shown.map((url, index) => {
				const at = items?.findIndex((item) => item.src === url) ?? -1;
				return (
					<ImageGrid.Item
						// biome-ignore lint/suspicious/noArrayIndexKey: a message's pictures never change once written.
						key={index}
						render={
							viewer === undefined || items === undefined || at < 0 ? (
								<div />
							) : (
								<ImageViewer.Trigger handle={viewer} pictures={items} index={at} />
							)
						}
					>
						<ImageGrid.Image alt={messages.imageOf(index + 1, urls.length)} loading="lazy" src={url} />
						{index === shown.length - 1 && more > 0 ? (
							<ImageGrid.Overlay>{messages.morePictures(more)}</ImageGrid.Overlay>
						) : null}
					</ImageGrid.Item>
				);
			})}
		</ImageGrid.Root>
	);
});
