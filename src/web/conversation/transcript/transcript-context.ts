// What a transcript's rows share beyond their conversation: the reveals of its texts.

import { createContext, use } from "react";
import type { Reveals } from "./reveals.ts";

/** The reveals of the transcript the rows below belong to. */
export const RevealsContext = createContext<Reveals | undefined>(undefined);

/** The reveals of this row's transcript. */
export function useReveals(): Reveals {
	const reveals = use(RevealsContext);
	if (reveals === undefined) throw new Error("useReveals needs a Transcript above it");
	return reveals;
}
