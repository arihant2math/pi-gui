// The pictures attached to the message, above the field: one chip each with a small view of it, its file's name and
// Remove.

import { Chip } from "@earendil-works/elanor-react";
import { memo } from "react";
import { messages } from "./messages.ts";
import styles from "./picture-strip.module.css";
import { type Picture, pictureSrc } from "./pictures.ts";

/** The attached pictures as chips; nothing without one. */
export function PictureStrip({ pictures, onRemove }: { pictures: readonly Picture[]; onRemove: (id: string) => void }) {
	if (pictures.length === 0) return null;
	return (
		<ul aria-label={messages.pictures} className={styles.strip} data-composer-pictures="">
			{pictures.map((picture) => (
				<PictureChip key={picture.id} onRemove={onRemove} picture={picture} />
			))}
		</ul>
	);
}

const PictureChip = memo(function PictureChip({
	picture,
	onRemove,
}: {
	picture: Picture;
	onRemove: (id: string) => void;
}) {
	return (
		<Chip.Root className={styles.chip} render={<li />}>
			<Chip.Icon>
				<img alt="" className={styles.view} src={pictureSrc(picture)} />
			</Chip.Icon>
			<Chip.Label>{picture.name}</Chip.Label>
			<Chip.Remove aria-label={messages.removePicture(picture.name)} onClick={() => onRemove(picture.id)} />
		</Chip.Root>
	);
});
