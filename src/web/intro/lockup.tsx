// After Pi Roam's hero (apps/roam/plugins/home/hero.tsx, MIT): its lockup without "ROAM" and the tagline.
//
// The Pi lockup (`Lockup`): the symbol's cells in the logo colours beside the "PI" lettering, as the brand's logo has
// them, where the intro lands (`intro.tsx` reveals its symbol and letters).

import { SYMBOL } from "./intro-blocks.ts";
import styles from "./lockup.module.css";
import { LETTERING_VIEW, PI_LETTERS } from "./pi-lettering.ts";

/** The lockup (see the file's head); decorative: what shows it names it. */
export function Lockup() {
	return (
		<span aria-hidden="true" className={styles.lockup}>
			<span className={styles.symbol} data-symbol="">
				{SYMBOL.map(([row, column, color]) => (
					<i data-color={color} key={`${row}:${column}`} style={{ gridArea: `${row + 1} / ${column + 1}` }} />
				))}
			</span>
			<svg aria-hidden="true" className={styles.wordmark} data-wordmark="" viewBox={LETTERING_VIEW}>
				{PI_LETTERS.map((d) => (
					<path d={d} key={d.slice(0, 16)} />
				))}
			</svg>
		</span>
	);
}
