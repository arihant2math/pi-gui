// The parts the web tools' steps share: a list of the texts a call asked with, a list of pages as titled links with
// their site, and a text from the web as Markdown. A long text shows its start and a long list its first pages,
// each with a toggle for the rest.

import { ExpandLessIcon } from "@earendil-works/elanor-icons-react/expand-less";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import { Button, Link } from "@earendil-works/elanor-react";
import { useMemo, useState } from "react";
import { firstLine } from "../conversation/tools/call-text.ts";
import { AnswerMarkdown } from "../conversation/transcript/answer-markdown.tsx";
import styles from "./detail-parts.module.css";
import { messages } from "./messages.ts";
import { siteOf, startOf, titleOf, type WebLink } from "./result-text.ts";

/** One text a call asked with (a query, a text looked for), and a quiet note after it (how often it was found). */
export interface Asked {
	readonly text: string;
	readonly note?: string;
}

/** The texts a call asked with, one under the other. */
export function AskedList({ asked }: { readonly asked: readonly Asked[] }) {
	return (
		<ul className={styles.list}>
			{asked.map(({ text, note }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the texts never change places, and two may be the same
				<li key={index} className={styles.asked}>
					<bdi>{text}</bdi>
					{note === undefined ? null : <span className={styles.note}>{note}</span>}
				</li>
			))}
		</ul>
	);
}

/** A text of a step as written: a claim, what a check came to. */
export function Words({ children }: { readonly children: string }) {
	return <p className={styles.words}>{children}</p>;
}

/** The pages a closed list shows. */
const SHOWN_LINKS = 5;

/** Pages as links that open in a new tab, each over its site, why it failed, and what it says about a claim. */
export function LinkList({ links }: { readonly links: readonly WebLink[] }) {
	const [open, setOpen] = useState(false);
	const cut = links.length > SHOWN_LINKS;
	return (
		<>
			<ul className={`${styles.list} ${styles.links}`}>
				{(open || !cut ? links : links.slice(0, SHOWN_LINKS)).map((link, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the pages never change places, and two may be the same
					<li key={index} className={styles.link}>
						<PageLink link={link} />
					</li>
				))}
			</ul>
			{cut ? (
				<Toggle open={open} onToggle={() => setOpen(!open)}>
					{open ? messages.showFirst(SHOWN_LINKS) : messages.showAllOf(links.length)}
				</Toggle>
			) : null}
		</>
	);
}

/** An address without its scheme, as a link without a title shows it. */
function bare(url: string): string {
	return url.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/$/, "");
}

function PageLink({ link }: { readonly link: WebLink }) {
	const site = siteOf(link.url);
	const title = titleOf(link);
	const error = firstLine(link.error ?? "");
	return (
		<>
			{/* Only an address on the web is a link: the text may come from anyone. */}
			{site === undefined ? (
				<bdi>{title ?? link.url}</bdi>
			) : (
				<Link href={link.url} target="_blank" rel="noopener noreferrer">
					{title ?? bare(link.url)}
				</Link>
			)}
			{site === undefined || title === undefined ? null : <span className={styles.note}>{site}</span>}
			{error === undefined ? null : <span className={styles.failure}>{error}</span>}
			{link.passages?.map((passage, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a page's passages never change places
				<q key={index} className={styles.passage}>
					{passage}
				</q>
			))}
		</>
	);
}

/** The characters a closed text shows at most: about a dozen lines of a step. */
const SHOWN_TEXT = 700;

/** A text from the web as Markdown, in a step's type: its start, and the whole once asked for. */
export function WebText({ text }: { readonly text: string }) {
	const [open, setOpen] = useState(false);
	const start = useMemo(() => startOf(text, SHOWN_TEXT), [text]);
	const cut = start.length < text.length;
	return (
		<>
			<div className={styles.written}>
				<AnswerMarkdown text={open ? text : start} />
			</div>
			{cut ? (
				<Toggle open={open} onToggle={() => setOpen(!open)}>
					{open ? messages.showLess : messages.showAll}
				</Toggle>
			) : null}
		</>
	);
}

/** The toggle under a shortened part, as a code block's. */
function Toggle(props: { readonly open: boolean; readonly onToggle: () => void; readonly children: string }) {
	const { open, onToggle, children } = props;
	return (
		<Button
			className={styles.toggle}
			hierarchy="tertiary"
			density="compact"
			iconEnd={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
			aria-expanded={open}
			onClick={onToggle}
		>
			{children}
		</Button>
	);
}
