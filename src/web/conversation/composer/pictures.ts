// The pictures attached to a message before it is sent: read from the files a person pasted, picked or dropped, kept
// by the composer beside its text, and sent as pi's image inputs. Reading a file takes a moment: a send waits for the
// files still being read, so a picture pasted just before Enter goes with its message.

import { useCallback, useMemo, useRef, useState } from "react";
import type { ImageInput } from "../../../protocol/methods.ts";
import type { Stored } from "../../kit/stored.ts";
import type { Message } from "./chips.tsx";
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
	/** The attached pictures once every file being read is among them or refused. */
	ready(): Promise<readonly Picture[]>;
	/** Takes all of them away: they were sent. */
	clear(): void;
	/** Puts `pictures` back in front of those attached since: their send was refused. */
	restore(pictures: readonly Picture[]): void;
}

const NONE: readonly Picture[] = [];

/**
 * The types that reach a model: those it reads and those pi converts for it. pi leaves out any other picture (an SVG,
 * AVIF or HEIC) and says so in the person's own message, so such a file isn't attached.
 */
const SENDABLE: readonly string[] = [
	"image/png",
	"image/apng",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"image/bmp",
	"image/tiff",
	"image/x-icon",
	"image/vnd.microsoft.icon",
];

/** What Attach's file picker offers. */
export const ACCEPT = SENDABLE.join(",");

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

/** What one composer leaves another: its pictures, and the words of its notice, such as for a file not attached. */
export interface LeftAttached {
	readonly pictures: readonly Picture[];
	readonly failure: string | undefined;
}

const left = new WeakMap<Stored<Message>, Promise<LeftAttached>>();

/** Leaves `attached` for the composer of `draft`, which isn't there yet. */
export function leaveAttached(draft: Stored<Message>, attached: Promise<LeftAttached>): void {
	left.set(draft, attached);
}

/** Takes what was left for the composer of `draft`, if anything was. */
export function takeLeftAttached(draft: Stored<Message>): Promise<LeftAttached> | undefined {
	const attached = left.get(draft);
	left.delete(draft);
	return attached;
}

/** A composer's attached pictures; `onRefused` takes the words for a file that wasn't attached. */
export function usePictures(onRefused: (text: string) => void): Pictures {
	const [list, setList] = useState(NONE);
	// The list as it is before the next render, and the files being read: what a send waits for and takes.
	const now = useRef(NONE);
	const reading = useRef(new Set<Promise<void>>());
	const change = useCallback((next: (before: readonly Picture[]) => readonly Picture[]) => {
		now.current = next(now.current);
		setList(now.current);
	}, []);
	const add = useCallback(
		(files: readonly File[]) => {
			const pictures = files.filter((file) => file.type.startsWith("image/"));
			if (pictures.length < files.length) onRefused(messages.onlyPictures);
			for (const file of pictures) {
				if (!SENDABLE.includes(file.type)) {
					onRefused(messages.pictureUnsendable(file.name));
					continue;
				}
				const one = read(file)
					.then(
						(picture) => change((before) => [...before, picture]),
						() => onRefused(messages.pictureUnread(file.name)),
					)
					.finally(() => reading.current.delete(one));
				reading.current.add(one);
			}
		},
		[onRefused, change],
	);
	const remove = useCallback((id: string) => change((before) => before.filter((each) => each.id !== id)), [change]);
	const ready = useCallback(async () => {
		while (reading.current.size > 0) await Promise.all(reading.current);
		return now.current;
	}, []);
	const clear = useCallback(() => change(() => NONE), [change]);
	const restore = useCallback(
		(pictures: readonly Picture[]) => change((before) => [...pictures, ...before]),
		[change],
	);
	return useMemo(() => ({ list, add, remove, ready, clear, restore }), [list, add, remove, ready, clear, restore]);
}
