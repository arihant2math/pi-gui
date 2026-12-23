// What extensions show beside the composer (`ctx.ui.setWidget`): quiet lines above the notices or below the footer.
// Their plain text: the colours an extension chose are a terminal's.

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
				<p className={styles.widget} key={widget.key}>
					{widget.lines.map((line) => line.text).join("\n")}
				</p>
			))}
		</div>
	);
});
