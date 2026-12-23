// Messages between the kernel's host (the session's host process) and the kernel process (child.ts), sent over a
// Unix socket with `frames.ts`. Ported from the owner's pip/codemode/protocol.ts.
import type { DiscoveryGlobal } from "@earendil-works/pi-codemode/discovery";

/**
 * Who printed something or made a call: a cell, a background task, or code with no known origin. A task's `cell` is
 * the one that started it, itself or through another task, if one did.
 */
export type Owner = { kind: "cell"; cell: number } | { kind: "task"; name: string; cell?: number } | { kind: "none" };

/** `console` is anything written to stdout or stderr; `text` comes from `text()` or a returned value. */
export type OutputKind = "console" | "text";

/** Host functions a script reaches: tool calls, tool discovery, and `models.*`. */
export type RpcMethod = "callTool" | "callToolRaw" | DiscoveryGlobal | `models.${string}`;

export interface CatalogEntry {
	name: string;
	description: string;
}

export type HostMessage =
	| {
			t: "run";
			cell: number;
			file: string;
			/** What the terminal shows as the cell starts: the script, for the person. */
			echo?: string;
			timeoutMs: number;
			catalog: CatalogEntry[];
			store: Record<string, unknown>;
	  }
	| { t: "abort"; cell: number }
	| { t: "cancel"; name: string }
	| { t: "rpcResult"; id: number; ok: true; value: unknown }
	| { t: "rpcResult"; id: number; ok: false; error: string };

type CellStatus = "ok" | "error" | "backgrounded" | "aborted";
export type TaskStatus = "ok" | "error" | "cancelled";

export type ChildMessage =
	| { t: "out"; owner: Owner; kind: OutputKind; text: string }
	| { t: "image"; owner: Owner; data: string; mimeType: string }
	| { t: "store"; key: string; value?: unknown }
	| { t: "cellDone"; cell: number; status: CellStatus; error?: string; task?: string }
	/** The person typed a line into the kernel's terminal; `code` is the script it stands for. */
	| { t: "line"; code: string }
	| { t: "taskStart"; name: string; cell?: number }
	| { t: "taskDone"; name: string; status: TaskStatus; value?: string; error?: string; durationMs: number }
	| { t: "rpc"; id: number; owner: Owner; method: RpcMethod; args: unknown };
