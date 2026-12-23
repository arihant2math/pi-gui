// A tool of the `pi-gui` MCP server: its name, the description a model reads, its input and its result as JSON Schema,
// and what it does. pi checks a call's arguments against `input` before the call reaches the server.

import { type Static, type TSchema, Type } from "typebox";

/** A tool of the server. A failure is thrown as an `Error` whose message the model reads. */
export interface Tool<I extends TSchema = TSchema, O extends TSchema = TSchema> {
	name: string;
	description: string;
	input: I;
	output: O;
	/** It changes nothing: it only reads. */
	readOnly?: boolean;
	/** It may wait for the person: the words its caller is told, again and again, so the call is not given up on. */
	waiting?: string;
	/** `signal` aborts when the caller gives up: the run was stopped, or its script ended. */
	run(args: Static<I>, signal: AbortSignal): Static<O> | Promise<Static<O>>;
}

/** A tool with its arguments and result typed from its schemas. */
export function tool<I extends TSchema, O extends TSchema>(tool: Tool<I, O>): Tool {
	return tool as unknown as Tool;
}

/** The schema of a text that is one of `values`. */
export function oneOf<const T extends readonly string[]>(values: T, description?: string) {
	return Type.Unsafe<T[number]>({
		type: "string",
		enum: [...values],
		...(description === undefined ? {} : { description }),
	});
}
