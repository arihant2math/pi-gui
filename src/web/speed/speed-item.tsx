// Tokens per second, the last of the figures below the composer and built as they are (conversation/composer/footer/
// figures-item.tsx, whose look it takes): the rate of the last second while an answer streams, the last answer's
// after (a dash if it came in one piece), nothing before the first. A narrow composer leaves it out
// (speed.module.css). Its popover holds the last answer's figures. The host sends the live rate a few times a second,
// and only this figure renders then.

import { memo, type ReactNode } from "react";
import type { Speed } from "../../protocol/session.ts";
import figures from "../conversation/composer/footer/figures.module.css";
import { defineFooterItem, type FooterItemProps } from "../conversation/composer/footer-items.ts";
import { Popover } from "../kit/overlays.ts";
import { messages } from "./messages.ts";
import styles from "./speed.module.css";

function SpeedItem({ state, conversation, narrow }: FooterItemProps) {
	// The side chat's answers aren't measured: no figure there. In a narrow composer the stylesheet hides the figure at
	// once; leaving it out here takes its open popover along, which would have nothing to stand at.
	return conversation === "side" || narrow ? null : <SpeedFigure speed={state.session.speed} />;
}

/** The figure and its popover; nothing without a live rate or a last answer. */
const SpeedFigure = memo(function SpeedFigure({ speed: { live, last } }: { speed: Speed }) {
	if (live === undefined && last === undefined) return null;
	const rate = live ?? last?.tokensPerSecond;
	return (
		<div className={`${figures.figures} ${styles.speed}`} data-composer-speed="">
			<Popover.Root>
				<Popover.Trigger
					aria-label={live === undefined ? messages.nameLast(rate) : messages.nameNow(live)}
					className={figures.figure}
					data-figure="speed"
				>
					<span data-figure-value="">{messages.figure(rate)}</span>
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align="end" side="top" sideOffset={4}>
						<Popover.Popup data-figure-detail="speed">
							<section className={figures.section}>
								<header className={figures.head}>
									<Popover.Title>{messages.title}</Popover.Title>
									<span className={figures.headline} data-figure-headline="">
										{last === undefined ? messages.noFigure : messages.figure(last.tokensPerSecond)}
									</span>
								</header>
								<dl className={figures.rows}>
									<Row label={messages.firstToken}>{last && messages.time(last.firstTokenMs)}</Row>
									<Row label={messages.output}>{last && messages.tokens(last.outputTokens)}</Row>
									<Row label={messages.streaming}>
										{last?.seconds === undefined ? undefined : messages.time(last.seconds * 1000)}
									</Row>
								</dl>
							</section>
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
		</div>
	);
});

/** One of the last answer's figures; a dash where there is none. */
function Row({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div>
			<dt>{label}</dt>
			<dd>{children ?? messages.noFigure}</dd>
		</div>
	);
}

defineFooterItem({ id: "speed", side: "end", order: 95, component: SpeedItem });
