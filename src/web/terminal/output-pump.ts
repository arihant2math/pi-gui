// From Pi Roam (apps/roam/plugins/terminals/output-pump.ts), without its socket's snapshots, sizes and
// acknowledgements: here what was written so far is output like the rest, with a mark after it.
//
// What a terminal's feed delivered, parsed into the page's terminal in time slices: up to `OUTPUT_BUDGET_MS` of the
// main thread per animation frame, then drawn in the same frame, so a flood (`find /`) never starves drawing. What
// was written before the page came is parsed in the same slices: a long scrollback would block the page otherwise.
// Only so much waits for a frame: beyond it output is parsed as it arrives, so that the page takes no more from the
// server than it parses (`taken-output.ts`), in the background too, where no frame comes.

/** One step the pump applies, in order: output, or the end of what was written before the page came. */
export type Applied = { readonly kind: "bytes"; readonly bytes: Uint8Array } | { readonly kind: "caughtUp" };

/** What the pump parses into. */
export type PumpTarget = {
	/** Whether the terminal can take output now (libghostty loaded); the pump waits until `resume`. */
	readonly ready: () => boolean;
	readonly apply: (applied: Applied) => void;
	/** A slice was parsed: the screen is to be drawn now. */
	readonly parsed: () => void;
};

/** Main-thread time per animation frame for parsing output. */
const OUTPUT_BUDGET_MS = 8;

/** The largest piece of output parsed at once. */
const OUTPUT_SLICE_BYTES = 64 * 1024;

/** The most output that waits for a frame. */
const QUEUED_BYTES = 128 * 1024;

/** A queue of delivered output, parsed into `target` frame by frame. */
export class OutputPump {
	readonly #target: PumpTarget;
	#queue: Applied[] = [];
	/** The bytes in the queue. */
	#queued = 0;
	#frame = 0;

	constructor(target: PumpTarget) {
		this.#target = target;
	}

	/** Queues `applied`; it is parsed from the next frame on, and what is over `QUEUED_BYTES` now. */
	push(applied: Applied): void {
		this.#queue.push(applied);
		if (applied.kind === "bytes") this.#queued += applied.bytes.length;
		while (this.#queued > QUEUED_BYTES && this.#target.ready()) this.#next();
		this.resume();
	}

	/** Parses at the next frame, if anything is queued (after the terminal became ready). */
	resume(): void {
		if (this.#frame !== 0 || this.#queue.length === 0) return;
		this.#frame = requestAnimationFrame(() => {
			this.#frame = 0;
			this.#parse();
		});
	}

	/** Stops parsing. */
	stop(): void {
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
		this.#queue = [];
		this.#queued = 0;
	}

	/** Parses for up to `OUTPUT_BUDGET_MS`, tells the target, and goes on next frame while output is queued. */
	#parse(): void {
		if (!this.#target.ready()) return;
		const deadline = performance.now() + OUTPUT_BUDGET_MS;
		while (this.#queue.length > 0 && performance.now() < deadline) this.#next();
		this.#target.parsed();
		this.resume();
	}

	/** Applies the queue's first step, or the first slice of a large one. */
	#next(): void {
		const next = this.#queue[0]!;
		if (next.kind === "bytes") this.#queued -= Math.min(next.bytes.length, OUTPUT_SLICE_BYTES);
		if (next.kind === "bytes" && next.bytes.length > OUTPUT_SLICE_BYTES) {
			this.#queue[0] = { kind: "bytes", bytes: next.bytes.subarray(OUTPUT_SLICE_BYTES) };
			this.#target.apply({ kind: "bytes", bytes: next.bytes.subarray(0, OUTPUT_SLICE_BYTES) });
			return;
		}
		this.#queue.shift();
		this.#target.apply(next);
	}
}
