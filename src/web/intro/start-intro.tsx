// The intro as the app starts (`StartIntro`): once per window (`plays.ts`), Pi Roam's intro (`intro.tsx`) plays on a
// cover in the canvas colour over the whole page, which loads under it and is there when the intro ends. In the Mac
// app the window's own cover has that colour and the intro starts as it lifts, so the two are one start. The intro
// over, the cover fades away as Pi Roam's Home leaves for an app, and the page takes presses and keys from that moment;
// cut short, the cover is gone at once. Nothing of it stays in the document.

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PiIntro } from "./intro.tsx";
import { Lockup } from "./lockup.tsx";
import { fadeOut, M, reducedMotion } from "./motion.ts";
import { playsNow } from "./plays.ts";
import styles from "./start-intro.module.css";

/** The intro over the page, where it plays (see the file's head). Mount it once, beside the page. */
export function StartIntro() {
	const [plays, setPlays] = useState(() => playsNow(() => sessionStorage));
	// On the body: the page's root is a stacking context of its own, under what the page opens over itself.
	return plays ? createPortal(<IntroCover onGone={() => setPlays(false)} />, document.body) : null;
}

/** The cover with the intro playing on it; `onGone` once it left, when it is to be taken away. */
export function IntroCover({ onGone }: { onGone: () => void }) {
	const cover = useRef<HTMLDivElement>(null);
	const [leaving, setLeaving] = useState(false);
	const done = (skipped: boolean) => {
		const element = cover.current;
		if (skipped || element === null) return onGone();
		setLeaving(true);
		void fadeOut(element, reducedMotion() ? M.fade : M.homeOut).then(onGone);
	};
	return (
		<div className={styles.cover} data-leaving={leaving ? "" : undefined} ref={cover}>
			<div className={styles.place}>
				<Lockup />
			</div>
			<PiIntro onDone={done} view={cover} />
		</div>
	);
}
