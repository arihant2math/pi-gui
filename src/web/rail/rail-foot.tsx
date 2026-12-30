// After Pi Roam's rail foot (apps/roam/plugins/coding/rail-foot-view.tsx): the Pi mark (a link to the start
// screen), Collapse beside it on a desktop, and the phone button and Settings at the end. In the collapsed rail these
// two sit above Expand, the mark last, so the tab order follows what people see.

import { DockToRightIcon } from "@earendil-works/elanor-icons-react/dock-to-right";
import { SettingsIcon } from "@earendil-works/elanor-icons-react/settings";
import { ButtonLink, Sidebar, Stack, Tooltip } from "@earendil-works/elanor-react";
import type { RailForm } from "../app/frame.tsx";
import { hrefOf, SETTINGS_START, usePlace } from "../app/router.ts";
import { PhoneButton } from "../away/phone-access.tsx";
import { PiMark } from "../kit/pi-mark.ts";
import { messages } from "./messages.ts";
import rail from "./rail.module.css";
import styles from "./rail-foot.module.css";

/** The rail's foot, in the form the rail stands in. */
export function RailFoot({ form }: { form: RailForm }) {
	const place = usePlace();
	const compact = form === "collapsed";
	const side = compact ? "inline-end" : "top";
	// A link home; in the compact rail it goes last, at the bottom.
	const mark = (
		<Tooltip.Root>
			<Tooltip.Trigger
				render={
					// biome-ignore lint/a11y/useAnchorContent: the trigger renders the mark inside it; the label names it.
					<a aria-label={messages.home} className={styles.mark} href={hrefOf({ screen: "start" })} />
				}
			>
				<PiMark size={20} />
			</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Positioner side={side}>
					<Tooltip.Popup>{messages.home}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
	const settings = (
		<Tooltip.Root>
			<Tooltip.Trigger
				render={
					<ButtonLink
						aria-label={messages.settings}
						className={styles.settings}
						density="compact"
						hierarchy="tertiary"
						href={hrefOf(place.route, SETTINGS_START)}
						iconStart={<SettingsIcon />}
					/>
				}
			/>
			<Tooltip.Portal>
				<Tooltip.Positioner side={side}>
					<Tooltip.Popup>{messages.settings}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
	const phone = <PhoneButton side={side} />;
	// The collapse control keeps its JSX slot in both states, so React keeps the element and its focus.
	return (
		<Stack
			align="center"
			className={`${rail.controls} ${styles.foot}`}
			data-form={form}
			data-rail-foot=""
			direction={compact ? "column" : "row"}
			gap="small"
		>
			{compact ? null : mark}
			{compact ? phone : null}
			{compact ? settings : null}
			{form === "drawer" ? null : (
				<Sidebar.Trigger
					aria-expanded={!compact}
					aria-label={compact ? messages.expandRail : messages.collapseRail}
					// biome-ignore lint/a11y/useValidAriaValues: omit Elanor's default toggle state; this disclosure announces aria-expanded instead.
					aria-pressed={undefined}
					className={styles.collapse}
				>
					<DockToRightIcon aria-hidden="true" />
				</Sidebar.Trigger>
			)}
			{compact ? mark : null}
			{compact ? null : phone}
			{compact ? null : settings}
		</Stack>
	);
}
