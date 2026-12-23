// An identity cache for derived values: a value built from the same inputs stays the same object, so a memoized
// component over it skips. From Pi Roam's plugins/transcript/row-cache.ts, for any value.

interface Kept {
	readonly inputs: readonly unknown[];
	readonly value: unknown;
}

/** Values by key, each with the inputs it was built from. Keys not asked for in a pass are dropped at its end. */
export class KeptValues {
	#before = new Map<string, Kept>();
	#seen = new Map<string, Kept>();

	/** The value of `key` built from `inputs`: the kept one when every input is the same, else `build()`'s. */
	keep<T>(key: string, inputs: readonly unknown[], build: () => T): T {
		const kept = this.#seen.get(key) ?? this.#before.get(key);
		const same =
			kept !== undefined &&
			kept.inputs.length === inputs.length &&
			kept.inputs.every((input, i) => input === inputs[i]);
		const value = same ? (kept.value as T) : build();
		this.#seen.set(key, same ? kept : { inputs, value });
		return value;
	}

	/** Ends a pass: keeps only what it asked for. */
	sweep(): void {
		this.#before = this.#seen;
		this.#seen = new Map();
	}
}
