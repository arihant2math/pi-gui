// A text written in while the reader watches, on Elanor's `TextReveal.Root`. Elanor's reveal paints over what React
// rendered and never renders: a streamed token still renders only the component that shows its text. From Pi Roam's
// plugins/transcript/written-in.tsx.

import { TextReveal } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import type { Reveal } from "./reveals.ts";

/** `children`, written in as `reveal` says while it arrives; `complete` once all of it did. */
export function WrittenIn(props: {
	readonly reveal: Reveal;
	readonly complete: boolean;
	readonly children: ReactNode;
}) {
	return (
		<TextReveal.Root handle={props.reveal.handle} from={props.reveal.from} complete={props.complete}>
			{props.children}
		</TextReveal.Root>
	);
}
