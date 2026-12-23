// What extensions say in the footer (`ctx.ui.setStatus`): quiet text at the end side, before the figures, in the
// order of their keys as pi's own footer has them, in the colours the extension chose (the page's sixteen, page.css).

import { memo } from "react";
import type { ExtensionUi } from "../../../../protocol/session.ts";
import { defineFooterItem, type FooterItemProps } from "../footer-items.ts";
import { messages } from "../messages.ts";
import styles from "./statuses-item.module.css";

function StatusesItem({ state }: FooterItemProps) {
	return <Statuses statuses={state.session.ui.statuses} />;
}

const Statuses = memo(function Statuses({ statuses }: { statuses: ExtensionUi["statuses"] }) {
	const shown = Object.keys(statuses)
		.sort()
		.map((key) => statuses[key]!)
		.filter((status) => status.text.trim() !== "");
	if (shown.length === 0) return null;
	// One line, as pi joins them; the whole of it on hover where the row cuts it.
	return (
		<output
			aria-label={messages.statuses}
			className={styles.statuses}
			data-composer-statuses=""
			title={shown.map((status) => status.text).join("\n")}
		>
			{shown.map((status) => (
				// The host's HTML: escaped text in spans whose styles it built from numbers.
				// biome-ignore lint/security/noDangerouslySetInnerHtml: see above.
				<span key={status.text} dangerouslySetInnerHTML={{ __html: status.html }} />
			))}
		</output>
	);
});

defineFooterItem({ id: "statuses", side: "end", order: 10, component: StatusesItem });
