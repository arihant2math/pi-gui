// The pictures attached to a message before it is sent: read from the files a person pasted, picked or dropped, kept
// by the composer beside its text, and sent as pi's image inputs.

import { useCallback, useMemo, useState } from "react";
import type { ImageInput } from "../../../protocol/methods.ts";
import { messages } from "./messages.ts";

/** An attached picture: its file's name and its data, as it is sent. */
export interface Picture extends ImageInput {
	readonly id: string;
	readonly name: string;
}

/** A composer's attached pictures. */
export interface Pictures {
	readonly list: readonly Picture[];
	/** Attaches the pictures among `files`; says through `onRefused` what was left out. */
	add(files: readonly File[]): void;
	remove(id: string): void;
	/** Takes all of them away: they were sent. */
	clear(): void;
	/** Puts `pictures` back in front of those attached since: their send was refused. */
	restore(pictures: readonly Picture[]): void;
}

const NONE: readonly Picture[] = [];

function read(file: File): Promise<Picture> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(reader.error);
		reader.onload = () => {
			// A data URL: "data:<type>;base64,<data>".
			const data = String(reader.result).split(",", 2)[1] ?? "";
			resolve({ id: crypto.randomUUID(), name: file.name, mimeType: file.type, data });
		};
		reader.readAsDataURL(file);
	});
}

/** The address of `picture` for an `<img>`. */
export function pictureSrc(picture: Picture): string {
	return `data:${picture.mimeType};base64,${picture.data}`;
}

/** The pictures of `list` as they are sent. */
export function imageInputs(list: readonly Picture[]): ImageInput[] {
	return list.map(({ mimeType, data }) => ({ mimeType, data }));
}

/** A composer's attached pictures; `onRefused` takes the words for a file that wasn't attached. */
export function usePictures(onRefused: (text: string) => void): Pictures {
	const [list, setList] = useState(NONE);
	const add = useCallback(
		(files: readonly File[]) => {
			const pictures = files.filter((file) => file.type.startsWith("image/"));
			if (pictures.length < files.length) onRefused(messages.onlyPictures);
			for (const file of pictures) {
				read(file).then(
					(picture) => setList((before) => [...before, picture]),
					() => onRefused(messages.pictureUnread(file.name)),
				);
			}
		},
		[onRefused],
	);
	const remove = useCallback((id: string) => setList((before) => before.filter((each) => each.id !== id)), []);
	const clear = useCallback(() => setList(NONE), []);
	const restore = useCallback((pictures: readonly Picture[]) => setList((before) => [...pictures, ...before]), []);
	return useMemo(() => ({ list, add, remove, clear, restore }), [list, add, remove, clear, restore]);
}
