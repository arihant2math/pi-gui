// The session's canvases: what the agent shows beside the conversation, kept in the session file as custom entries
// (data for the page, never read by the model) and in `state.canvases` for the page. A canvas given as a path keeps
// the path: its file is read when it is shown and again when the session is reopened. An image's data stays out of
// the state; the page asks for it.

import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, resolve } from "node:path";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";
import type { Canvas } from "../../../protocol/session.ts";
import type { HostContext } from "../../feature.ts";

/** The custom entries that record canvases. */
export const CANVAS_ENTRY = "pi-gui:canvas";

/** The largest text a canvas shows, in characters, and the largest picture, in bytes. */
const MAX_TEXT = 2 * 1024 * 1024;
const MAX_IMAGE = 20 * 1024 * 1024;

/** Values a canvas sent that no call waits for yet: the newest are kept. */
const MAX_EVENTS = 100;

/** A canvas as the session file keeps it: with its text, or the path of its file, or (an image) its data. */
export interface StoredCanvas {
	id: string;
	title: string;
	kind: Canvas["kind"];
	content?: string;
	path?: string;
	/** In pi's own shape of an image, so the wire leaves its data behind as it does a message's. */
	image?: { type: "image"; mimeType: string; data: string };
	language?: string;
	line?: number;
	updatedAt: number;
}

/** One entry's data: a canvas shown or changed, or one removed. */
type CanvasRecord = { op: "show"; canvas: StoredCanvas } | { op: "close"; id: string };

/** A value an `html` canvas sent with `pi.send`. */
export interface CanvasEvent {
	id: string;
	value: unknown;
}

/** How a wait for a canvas's value ends. */
export type Waited = { status: "received"; id: string; value: unknown } | { status: "timed_out" | "closed" };

interface Waiter {
	id: string | undefined;
	settle(waited: Waited): void;
}

const IMAGE_TYPES: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".webp": "image/webp",
	".avif": "image/avif",
	".bmp": "image/bmp",
	".svg": "image/svg+xml",
};

/** The type of the picture a path names by its ending, if it names one. */
export function imageType(path: string): string | undefined {
	return IMAGE_TYPES[extname(path).toLowerCase()];
}

/** Why a file gave nothing, in the words the tool cards use for the same. */
function unreadable(path: string, error: unknown): Error {
	const code = (error as NodeJS.ErrnoException).code;
	if (code === "ENOENT") return new Error(`No such file: ${path}`);
	if (code === "EACCES") return new Error(`No permission: ${path}`);
	if (code === "EISDIR") return new Error(`A folder, not a file: ${path}`);
	return error instanceof Error ? error : new Error(String(error));
}

function read(path: string, limit: number, unit: string): Buffer {
	try {
		if (statSync(path).size > limit) throw new Error(`${path} is larger than ${limit / 1024 / 1024} MiB${unit}.`);
		return readFileSync(path);
	} catch (error) {
		throw unreadable(path, error);
	}
}

/** The session's canvases (see the file's head). */
export class Canvases {
	private readonly host: HostContext;
	private readonly stored = new Map<string, StoredCanvas>();
	private readonly shown = new Map<string, Canvas>();
	private events: CanvasEvent[] = [];
	private readonly waiters = new Set<Waiter>();

	constructor(host: HostContext) {
		this.host = host;
	}

	/** `path` as a file's place: `~` is the person's home, anything relative counts from the session's folder. */
	resolve(path: string): string {
		const home = path === "~" || path.startsWith("~/") ? homedir() + path.slice(1) : path;
		return resolve(this.host.runtime.cwd, home);
	}

	/** Take the canvases a session's entries record: when a session starts, is reloaded, or replaces another. */
	restore(entries: readonly SessionEntry[]): void {
		this.stored.clear();
		this.shown.clear();
		this.events = [];
		for (const waiter of [...this.waiters]) waiter.settle({ status: "closed" });
		for (const entry of entries) {
			if (entry.type !== "custom" || entry.customType !== CANVAS_ENTRY) continue;
			const record = entry.data as Partial<CanvasRecord> | undefined;
			if (record?.op === "show" && typeof record.canvas?.id === "string")
				this.stored.set(record.canvas.id, record.canvas);
			else if (record?.op === "close" && typeof record.id === "string") this.stored.delete(record.id);
		}
		for (const canvas of this.stored.values()) this.shown.set(canvas.id, this.draw(canvas));
		this.publish();
	}

	/** Every canvas, in the order they were first shown. */
	list(): StoredCanvas[] {
		return [...this.stored.values()];
	}

	/** The canvas `id` as it is kept. */
	get(id: string): StoredCanvas {
		const canvas = this.stored.get(id);
		if (!canvas) throw new Error(`There is no canvas "${id}". canvas_list names the session's canvases.`);
		return canvas;
	}

	/** The canvas `id` as the page has it: with the text it shows now. */
	view(id: string): Canvas {
		this.get(id);
		return this.shown.get(id) as Canvas;
	}

	/** Show a canvas or replace the one of its id, and write it to the session. A file that can't be read fails it. */
	put(canvas: StoredCanvas): void {
		if ((canvas.content?.length ?? 0) > MAX_TEXT) throw new Error("A canvas holds at most 2 MiB of text.");
		if (canvas.kind === "image" && canvas.path !== undefined) read(canvas.path, MAX_IMAGE, "");
		const drawn = this.draw(canvas);
		if (drawn.error !== undefined) throw new Error(drawn.error);
		this.stored.set(canvas.id, canvas);
		this.shown.set(canvas.id, drawn);
		this.record({ op: "show", canvas });
		this.publish();
	}

	/** Remove a canvas from the session. Answers whether there was one. */
	remove(id: string): boolean {
		if (!this.stored.delete(id)) return false;
		this.shown.delete(id);
		this.events = this.events.filter((event) => event.id !== id);
		for (const waiter of [...this.waiters]) if (waiter.id === id) waiter.settle({ status: "closed" });
		this.record({ op: "close", id });
		this.publish();
		return true;
	}

	/** The picture of an `image` canvas: its data, or its file as it is now. */
	image(id: string): { mimeType: string; data: string } {
		const canvas = this.get(id);
		if (canvas.image) return { mimeType: canvas.image.mimeType, data: canvas.image.data };
		if (canvas.kind !== "image" || canvas.path === undefined) throw new Error("That canvas is not a picture.");
		const bytes = read(canvas.path, MAX_IMAGE, "");
		return { mimeType: imageType(canvas.path) ?? "application/octet-stream", data: bytes.toString("base64") };
	}

	/** A value canvas `id` sent: the call that waits for it gets it, else it is kept for the next one. */
	send(id: string, value: unknown): void {
		this.get(id);
		const waiter = [...this.waiters].find((each) => each.id === undefined || each.id === id);
		if (waiter) waiter.settle({ status: "received", id, value });
		else this.events = [...this.events, { id, value }].slice(-MAX_EVENTS);
	}

	/** The next value canvas `id` sends, or any canvas without one: a kept value first, the oldest. */
	wait(id: string | undefined, signal: AbortSignal, timeout: number | undefined): Promise<Waited> {
		const kept = this.events.findIndex((event) => id === undefined || event.id === id);
		if (kept !== -1) {
			const [event] = this.events.splice(kept, 1) as [CanvasEvent];
			return Promise.resolve({ status: "received", ...event });
		}
		return new Promise((resolve) => {
			const stop = () => waiter.settle({ status: "timed_out" });
			const timer = timeout === undefined ? undefined : setTimeout(stop, timeout);
			const waiter: Waiter = {
				id,
				settle: (waited) => {
					clearTimeout(timer);
					signal.removeEventListener("abort", stop);
					this.waiters.delete(waiter);
					resolve(waited);
				},
			};
			signal.addEventListener("abort", stop, { once: true });
			this.waiters.add(waiter);
		});
	}

	/** A kept canvas as the page shows it: a file's text is read now, and why it gave none is said in its place. */
	private draw(canvas: StoredCanvas): Canvas {
		const { id, title, kind, path, language, line, updatedAt } = canvas;
		let content = canvas.content ?? "";
		let error: string | undefined;
		if (path !== undefined && kind !== "image") {
			try {
				content = read(path, MAX_TEXT, " of text").toString("utf8");
			} catch (failure) {
				error = (failure as Error).message;
			}
		}
		return { id, title, kind, content, path, language, line, error, updatedAt };
	}

	private record(record: CanvasRecord): void {
		this.host.session.sessionManager.appendCustomEntry(CANVAS_ENTRY, record);
	}

	private publish(): void {
		this.host.patchState({ canvases: [...this.shown.values()] });
	}
}
