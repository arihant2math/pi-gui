// What extensions say in the footer (`ctx.ui.setStatus`): quiet text at the end side, before the figures, in the
// order of their keys as pi's own footer has them. Their plain text: the colours an extension chose are a terminal's.

import { memo } from "react";
import type { ExtensionUi } from "../../../../protocol/session.ts";
import { defineFooterItem, type FooterItemProps } from "../footer-items.ts";
import { messages } from "../messages.ts";
import styles from "./statuses-item.module.css";

function StatusesItem({ state }: FooterItemProps) {
	return <Statuses statuses={state.session.ui.statuses} />;
}

const Statuses = memo(function Statuses({ statuses }: { statuses: ExtensionUi["statuses"] }) {
	const texts = Object.keys(statuses)
		.sort()
		.map((key) => statuses[key]!.text)
		.filter((text) => text.trim() !== "");
	if (texts.length === 0) return null;
	// One line, as pi joins them; the whole of it on hover where the row cuts it.
	return (
		<output
			aria-label={messages.statuses}
			className={styles.statuses}
			data-composer-statuses=""
			title={texts.join("\n")}
		>
			{texts.map((text) => (
				<span key={text}>{text}</span>
			))}
		</output>
	);
});

defineFooterItem({ id: "statuses", side: "end", order: 10, component: StatusesItem });
