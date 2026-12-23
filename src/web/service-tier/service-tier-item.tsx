// The footer's service tier, beside the thinking level and built as it is (conversation/composer/footer/
// thinking-item.tsx): Elanor's dropdown behind a ghost trigger, over the tiers the session's model offers, the one in
// use shown and checked. A pick holds for the model's provider, in this session and in the ones started after.
// Absent for a model that offers no tier. When the provider served the last answer at a lower tier than the one
// chosen, the trigger says so after the tier's name.

import { Dropdown } from "@earendil-works/elanor-react";
import { memo } from "react";
import type { ServiceTier } from "../../protocol/session.ts";
import model from "../conversation/composer/footer/model-item.module.css";
import { useReturnFocus } from "../conversation/composer/footer/return-focus.ts";
import { useFooterHost } from "../conversation/composer/footer-host.ts";
import { defineFooterItem, type FooterItemProps } from "../conversation/composer/footer-items.ts";
import { errorText } from "../notices/notices.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import styles from "./service-tier.module.css";

function ServiceTierItem({ session, state }: FooterItemProps) {
	const tier = state.session.serviceTier;
	if (tier.options.length === 0) return null;
	return <PickTier session={session} tier={tier} />;
}

/** The label of the tier the last answer was served at, when that is a lower one than the tier chosen. */
function servedLower({ options, selected, served }: ServiceTier): string | undefined {
	const at = options.findIndex((option) => option.id === served);
	return at !== -1 && at < options.findIndex((option) => option.id === selected) ? options[at]?.label : undefined;
}

/** The tier's trigger and list. The tier shown, picked again, changes nothing. */
const PickTier = memo(function PickTier({ session, tier }: { session: string; tier: ServiceTier }) {
	const server = useServer();
	const host = useFooterHost();
	const focus = useReturnFocus(host.focus);
	const labelOf = (id: string) => tier.options.find((option) => option.id === id)?.label ?? id;
	const lower = servedLower(tier);
	const chosen = labelOf(tier.selected);
	return (
		<Dropdown.Root
			onOpenChange={(open, details) => {
				if (!open) focus.closed(details.reason);
			}}
			onValueChange={(next: string | null) => {
				if (next === null || next === tier.selected) return;
				server.call("session.setServiceTier", { session, tier: next }).then(
					() => focus.picked(messages.picked(labelOf(next))),
					(error) => host.fail(messages.refused(labelOf(next), errorText(error))),
				);
			}}
			value={tier.selected}
		>
			<Dropdown.Trigger
				aria-label={lower === undefined ? messages.picked(chosen) : messages.pickedServed(chosen, lower)}
				className={model.thinking}
				data-service-tier-picker=""
				density="compact"
				ref={focus.trigger}
				variant="ghost"
			>
				<Dropdown.Value>
					{(shown: string) => (
						<>
							{labelOf(shown)}
							{lower === undefined ? null : <span className={styles.served}> {messages.served(lower)}</span>}
						</>
					)}
				</Dropdown.Value>
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup data-service-tiers="" finalFocus={focus.finalFocus} ref={focus.popup}>
						<Dropdown.List>
							{tier.options.map((option) => {
								const note =
									lower !== undefined && option.id === tier.selected
										? messages.servedNote(lower)
										: option.note;
								return (
									<Dropdown.Item
										className={styles.option}
										data-service-tier={option.id}
										key={option.id}
										value={option.id}
									>
										<Dropdown.ItemText>{option.label}</Dropdown.ItemText>
										{note === undefined ? null : <span className={styles.note}>{note}</span>}
										<Dropdown.ItemIndicator />
									</Dropdown.Item>
								);
							})}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
});

defineFooterItem({ id: "service-tier", side: "start", order: 30, component: ServiceTierItem });
