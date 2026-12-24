// From Pi Roam (apps/roam/plugins/commands/failure-notices.tsx), reading the page's notice store and showing an
// agent's notices beside failed commands; a notice may hold a detail under its words and one or two acts.
//
// The page's notices: each an Elanor `Notice` in a column at the bottom of the window, above the page. One closes
// with its × or on its own after a while, though not under the pointer, with the focus in it, or with its detail
// open; a few at most stay, the newest last. While a request waits, the column stands above its card.

import { Notice } from "@earendil-works/elanor-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { holdRootSize } from "../kit/index.ts";
import { messages } from "./messages.ts";
import styles from "./notice-column.module.css";
import { dismissNotice, errorText, type NoticeAction, type NoticeItem, notify, useNotices } from "./notices.ts";

/** How long a notice stays unless closed before. */
const SHOWN_MS = 8_000;

const SEMANTIC = { info: "information", warning: "warning", error: "negative" } as const;

/** The column of notices; nothing while there are none. */
export function NoticeColumn() {
	const notices = useNotices();
	if (notices.length === 0) return null;
	return createPortal(
		<div className={styles.notices} data-notices="" ref={holdSize}>
			{notices.map((notice) => (
				<NoticeView key={notice.id} notice={notice} />
			))}
		</div>,
		document.body,
	);
}

/** `--notices-block-size` is the column's height while it shows: the room a waiting request's card leaves it. */
function holdSize(column: HTMLElement | null): (() => void) | undefined {
	if (column === null) return;
	return holdRootSize("--notices-block-size", column, () => column.offsetHeight);
}

function NoticeView({ notice }: { notice: NoticeItem }) {
	const { id, detail, actions } = notice;
	// Someone is at it: under the pointer, holding the focus, or reading its detail.
	const [held, setHeld] = useState({ pointer: false, focus: false, open: false });
	const kept = held.pointer || held.focus || held.open;
	useEffect(() => {
		if (kept) return;
		const timer = setTimeout(() => dismissNotice(id), SHOWN_MS);
		return () => clearTimeout(timer);
	}, [id, kept]);
	return (
		<Notice.Root
			className={styles.notice}
			data-notice={notice.level}
			live
			onBlur={() => setHeld((now) => ({ ...now, focus: false }))}
			onClose={() => dismissNotice(id)}
			onFocus={() => setHeld((now) => ({ ...now, focus: true }))}
			onOpenChange={(open) => setHeld((now) => ({ ...now, open }))}
			onPointerEnter={() => setHeld((now) => ({ ...now, pointer: true }))}
			onPointerLeave={() => setHeld((now) => ({ ...now, pointer: false }))}
			semantic={SEMANTIC[notice.level]}
		>
			<Notice.Icon />
			{detail === undefined ? (
				<Notice.Title className={styles.title}>{notice.text}</Notice.Title>
			) : (
				<Notice.Trigger className={styles.trigger}>{notice.text}</Notice.Trigger>
			)}
			{actions === undefined ? null : (
				<Notice.Actions>
					{actions.map((action) => (
						<Action action={action} key={action.label} />
					))}
				</Notice.Actions>
			)}
			<Notice.Close aria-label={messages.close} />
			{detail === undefined ? null : <Notice.Detail className={styles.detail}>{detail}</Notice.Detail>}
		</Notice.Root>
	);
}

/** One act of a notice: a link to an address outside the app, or a button whose label says once it is done. */
function Action({ action }: { action: NoticeAction }) {
	const [done, setDone] = useState(false);
	if ("href" in action) {
		// The action's words become the link's.
		// biome-ignore lint/a11y/useAnchorContent: see above
		const link = <a className={styles.link} href={action.href} rel="noopener" target="_blank" />;
		return (
			<Notice.Action nativeButton={false} render={link}>
				{action.label}
			</Notice.Action>
		);
	}
	const run = async () => {
		try {
			await action.run();
			setDone(true);
		} catch (error) {
			notify("error", messages.failed(action.label, errorText(error)));
		}
	};
	return (
		<Notice.Action data-notice-action="" onClick={run}>
			{done ? (action.done ?? action.label) : action.label}
		</Notice.Action>
	);
}
