// The session composer's footer row (after Pi Roam's plugins/transcript/composer-footer.tsx): the pickers at its
// start, the figures at its end, each an item of the registry (`footer-items.ts`). A feature adds an item with a file
// of its own, imported here once.

import "./footer/model-item.tsx";
import "./footer/thinking-item.tsx";
import "./footer/statuses-item.tsx";
import "./footer/figures-item.tsx";
import "../../service-tier/service-tier-item.tsx";
import "../../speed/speed-item.tsx";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import styles from "./footer.module.css";
import { type FooterItemProps, footerItems } from "./footer-items.ts";

/** Elanor's footer and the figures switch to their short form at a panel up to this wide, in rem. */
const NARROW_REM = 40;

/** The row's two sides over the registry's items. Renders inside Elanor's `Composer.Footer`. */
export function ComposerFooter(props: Omit<FooterItemProps, "narrow">) {
	const start = useRef<HTMLDivElement>(null);
	const narrow = useNarrowPanel(start);
	return (
		<>
			<div className={styles.pickers} ref={start}>
				{footerItems("start").map((item) => (
					<item.component key={item.id} {...props} narrow={narrow} />
				))}
			</div>
			<div className={styles.details}>
				{footerItems("end").map((item) => (
					<item.component key={item.id} {...props} narrow={narrow} />
				))}
			</div>
		</>
	);
}

/**
 * Whether the composer's panel around `inside` is narrow, by the same measure as the stylesheets' container queries:
 * an item that draws its short form in code agrees with those that do it in CSS.
 */
function useNarrowPanel(inside: RefObject<Element | null>): boolean {
	const [narrow, setNarrow] = useState(false);
	useLayoutEffect(() => {
		const panel = inside.current?.closest("[data-composer]");
		if (panel == null) return;
		// The rem is read each time: the page's text size changes it, and the panel's height with it.
		const measure = () => {
			const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
			setNarrow(panel.clientWidth <= NARROW_REM * rem);
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(panel);
		return () => observer.disconnect();
	}, [inside]);
	return narrow;
}
