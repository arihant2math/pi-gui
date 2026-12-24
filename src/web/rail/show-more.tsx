// "Show more" below a project's rows or Settled's: it goes with the last page it brings.

import { Button } from "@earendil-works/elanor-react";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { messages } from "./messages.ts";
import styles from "./rail.module.css";
import { passFocus } from "./rail-focus.ts";

/** The list's last line, while more rows wait. */
export function ShowMore({ onClick }: { onClick: () => void }) {
	const item = useRef<HTMLLIElement>(null);
	useLayoutEffect(() => {
		const own = item.current;
		return () => {
			if (!own?.contains(document.activeElement)) return;
			// The focus goes on to the first row the page brought, which stands after what was the last.
			const last = own.previousElementSibling;
			passFocus(() => [last?.nextElementSibling, last].map((row) => row?.querySelector<HTMLElement>("a[href]")));
		};
	}, []);
	return (
		<li ref={item} style={{ "--rail-depth": 1 } as CSSProperties}>
			<Button className={styles.below} density="compact" hierarchy="tertiary" onClick={onClick}>
				{messages.showMore}
			</Button>
		</li>
	);
}
