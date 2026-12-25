// A text written in while the reader watches, on Elanor's `TextReveal.Root`. Elanor's reveal paints over what React
// rendered and never renders: a streamed token still renders only the component that shows its text. From Pi Roam's
// plugins/transcript/written-in.tsx.

import { TextReveal } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { useReducedMotion } from "../../intro/motion.ts";
import type { Reveal } from "./reveals.ts";

/**
 * `children`, written in as `reveal` says while it arrives; `complete` once all of it did. Reduced motion turned on
 * meanwhile ends the reveal: Elanor's would keep what arrives from then on unseen until the text is complete, so it is
 * told that it is, and the text shows as it arrives from there on.
 */
export function WrittenIn(props: {
	readonly reveal: Reveal;
	readonly complete: boolean;
	readonly children: ReactNode;
}) {
	const reduced = useReducedMotion();
	return (
		<TextReveal.Root handle={props.reveal.handle} from={props.reveal.from} complete={props.complete || reduced}>
			{props.children}
		</TextReveal.Root>
	);
}
