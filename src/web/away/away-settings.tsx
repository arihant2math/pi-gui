// The settings section of a Mac left alone: when it stays awake, how long it lets phones in, and which.

import { SmartphoneIcon } from "@earendil-works/elanor-icons-react/smartphone";
import { Button } from "@earendil-works/elanor-react";
import type { AwaySettings } from "../../protocol/methods.ts";
import { ConfirmPopover } from "../kit/confirm-popover.tsx";
import { InputRow, RowHeading, RowList, RowNote, SwitchRow, ValueRow } from "../settings/rows.tsx";
import { defineSettingsSection } from "../settings/sections.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import { useAway } from "./use-away.ts";

function AwaySection() {
	const server = useServer();
	const away = useAway();
	if (away === undefined) return null;
	const { settings, phones } = away;
	const set = (patch: Partial<AwaySettings>) => server.call("away.set", patch);
	const setHours = (key: "workHours" | "phoneHours") => (typed: string) => {
		const hours = Number(typed.trim().replace(",", "."));
		return Number.isNaN(hours) ? Promise.reject(new Error(messages.notHours)) : set({ [key]: hours });
	};
	return (
		<>
			<RowHeading>{messages.keepAwake}</RowHeading>
			{away.awake ? <RowNote>{messages.awakeNow}</RowNote> : null}
			<RowList>
				<SwitchRow
					checked={settings.whileWorking}
					description={messages.whileSessionsMeans}
					label={messages.whileSessions}
					onChange={(whileWorking) => set({ whileWorking })}
				/>
				<InputRow
					description={messages.workHoursMeans}
					label={messages.workHours}
					numeric
					onChange={setHours("workHours")}
					unit={messages.hours}
					value={String(settings.workHours)}
				/>
				<SwitchRow
					checked={settings.onBattery}
					description={messages.onBatteryMeans}
					label={messages.onBattery}
					onChange={(onBattery) => set({ onBattery })}
				/>
				<SwitchRow checked={settings.display} label={messages.display} onChange={(display) => set({ display })} />
				<SwitchRow
					checked={false}
					description={messages.lidClosedMeans}
					disabled
					label={messages.lidClosed}
					onChange={() => {}}
				/>
			</RowList>
			<RowHeading>{messages.phoneAccess}</RowHeading>
			<RowList>
				<InputRow
					description={messages.phoneHoursMeans}
					label={messages.phoneHours}
					numeric
					onChange={setHours("phoneHours")}
					unit={messages.hours}
					value={String(settings.phoneHours)}
				/>
				{phones.map((phone) => (
					<ValueRow
						control={
							<ConfirmPopover
								act={messages.remove}
								onConfirm={() => server.call("phone.forget", { id: phone.id })}
								text={messages.removeMeans}
								title={messages.removePhone(phone.name)}
								trigger={
									<Button density="compact" hierarchy="secondary">
										{messages.removeEllipsis}
									</Button>
								}
							/>
						}
						description={phone.connected ? messages.phoneConnected : undefined}
						key={phone.id}
						label={phone.name}
					/>
				))}
			</RowList>
			{phones.length === 0 ? <RowNote>{messages.noPhones}</RowNote> : null}
		</>
	);
}

defineSettingsSection({
	id: "away",
	title: messages.away,
	icon: SmartphoneIcon,
	component: AwaySection,
});
