// What a feature adds to a message the person sent: quiet actions under it and in its menu (Fork from here, Edit and
// resend), and what stands below it while one of them asks for more. One hook, set by the feature that has them.

import type { ReactNode } from "react";
import type { RowOf } from "../model/rows.ts";
import type { MessageAction } from "./rows/user-row.tsx";

/** A sent message's actions, and what shows below the message. */
export interface MessageActions {
	readonly actions: readonly MessageAction[];
	readonly below: ReactNode;
}

let hook: ((row: RowOf<"user">) => MessageActions | undefined) | undefined;

/** Sets the hook that gives each sent message its actions. Call it once, at a module's top level. */
export function defineMessageActions(use: (row: RowOf<"user">) => MessageActions | undefined): void {
	hook = use;
}

/** The actions of the message of `row`; none without a feature that has them. A hook: the registry never changes. */
export function useMessageActions(row: RowOf<"user">): MessageActions | undefined {
	return hook?.(row);
}
