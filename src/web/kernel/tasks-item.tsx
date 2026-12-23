// Background tasks in the composer's footer: while the kernel has any, how many, in the figures' look and before
// them; a press opens the Kernel pane, where they are listed. Nothing while no task runs, and nothing in a narrow
// composer, whose footer has no room for it.

import { memo } from "react";
import figures from "../conversation/composer/footer/figures.module.css";
import { defineFooterItem, type FooterItemProps } from "../conversation/composer/footer-items.ts";
import { usePanes } from "../panes/panes.ts";
import { messages } from "./messages.ts";
import styles from "./tasks-item.module.css";

function TasksItem({ state, conversation }: FooterItemProps) {
	return conversation === "main" ? <Running count={state.session.kernel.tasks.length} /> : null;
}

const Running = memo(function Running({ count }: { count: number }) {
	const panes = usePanes();
	if (count === 0) return null;
	return (
		<div className={`${figures.figures} ${styles.tasks}`} data-composer-tasks="">
			<button className={figures.figure} onClick={() => panes.open("kernel")} type="button">
				{messages.running(count)}
			</button>
		</div>
	);
});

defineFooterItem({ id: "kernel-tasks", side: "end", order: 80, component: TasksItem });
