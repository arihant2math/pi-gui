// The sign of a working agent: pi's braille comet, running while its agent works, still and grey at rest. Its look:
// working-mark.module.css. From Pi Roam's plugins/transcript/rows/working-mark.tsx.

import styles from "./working-mark.module.css";

/** The comet: running while `working`, still otherwise. */
export function WorkingMark({ working, className }: { readonly working: boolean; readonly className?: string }) {
	return (
		<span
			aria-hidden
			className={className === undefined ? styles.mark : `${styles.mark} ${className}`}
			data-working={working ? "" : undefined}
		/>
	);
}
