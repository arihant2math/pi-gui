// What extensions show beside the composer (`ctx.ui.setWidget`): quiet lines above the notices or below the footer.
// In the colours the extension chose (the page's sixteen, page.css).

import { memo } from "react";
import type { ExtensionUi } from "../../../protocol/session.ts";
import styles from "./widgets.module.css";

/** The widgets of one `placement`, each its lines; nothing without one. */
export const Widgets = memo(function Widgets({
	widgets,
	placement,
}: {
	widgets: ExtensionUi["widgets"];
	placement: ExtensionUi["widgets"][number]["placement"];
}) {
	const shown = widgets.filter((widget) => widget.placement === placement && widget.lines.length > 0);
	if (shown.length === 0) return null;
	return (
		<div className={styles.widgets} data-composer-widgets={placement}>
			{shown.map((widget) => (
				<p
					className={styles.widget}
					key={widget.key}
					// The host's HTML: escaped text in spans whose styles it built from numbers.
					// biome-ignore lint/security/noDangerouslySetInnerHtml: see above.
					dangerouslySetInnerHTML={{ __html: widget.lines.map((line) => line.html).join("\n") }}
				/>
			))}
		</div>
	);
});
