// From Pi Roam (apps/roam/plugins/commands/failure-notices.tsx), reading the page's notice store and showing an
// agent's notices beside failed commands.
//
// The page's notices: each an Elanor `Notice` in a column at the bottom of the window, above the page. One closes
// with its × or on its own after a while; a few at most stay, the newest last.

import { Notice } from "@earendil-works/elanor-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { messages } from "./messages.ts";
import styles from "./notice-column.module.css";
import { dismissNotice, type NoticeItem, useNotices } from "./notices.ts";

/** How long a notice stays unless closed before. */
const SHOWN_MS = 8_000;

const SEMANTIC = { info: "information", warning: "warning", error: "negative" } as const;

/** The column of notices; nothing while there are none. */
export function NoticeColumn() {
	const notices = useNotices();
	if (notices.length === 0) return null;
	return createPortal(
		<div className={styles.notices} data-notices="">
			{notices.map((notice) => (
				<NoticeView key={notice.id} notice={notice} />
			))}
		</div>,
		document.body,
	);
}

function NoticeView({ notice }: { notice: NoticeItem }) {
	const { id } = notice;
	useEffect(() => {
		const timer = setTimeout(() => dismissNotice(id), SHOWN_MS);
		return () => clearTimeout(timer);
	}, [id]);
	return (
		<Notice.Root
			className={styles.notice}
			data-notice={notice.level}
			live
			onClose={() => dismissNotice(id)}
			semantic={SEMANTIC[notice.level]}
		>
			<Notice.Icon />
			<Notice.Title>{notice.text}</Notice.Title>
			<Notice.Close aria-label={messages.close} />
		</Notice.Root>
	);
}
