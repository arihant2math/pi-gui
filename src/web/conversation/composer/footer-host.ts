// What a footer item asks of the composer it stands in: a place for the words of a refusal (above the field, where
// the composer's own are), the focus back in the text after a pick, and the model picker's handle, so the composer's
// "Choose model" opens it.

import { createContext, type RefObject, use } from "react";

/** The model picker as the composer opens it. */
export interface ModelPickerHandle {
	open(): void;
}

/** The composer a footer item stands in. */
export interface FooterHost {
	/** Shows `text` above the field: what pi said when it refused a pick. */
	fail(text: string): void;
	/** Puts the focus back in the message; not on a touch screen, where it would raise the keyboard. */
	focus(): void;
	modelPicker: RefObject<ModelPickerHandle | null>;
}

/** The composer the footer below stands in. */
export const FooterHostContext = createContext<FooterHost | undefined>(undefined);

/** The composer this footer item stands in. */
export function useFooterHost(): FooterHost {
	const host = use(FooterHostContext);
	if (host === undefined) throw new Error("useFooterHost needs a composer above it");
	return host;
}
