// The phone button of the rail's foot, and its popover: turns phone access on and off, says how long it stays on, and
// shows the code that pairs a phone. With no phone paired yet the code shows as soon as access is on.

import { SmartphoneIcon } from "@earendil-works/elanor-icons-react/smartphone";
import { Button, Checkbox, IconButton, Tooltip } from "@earendil-works/elanor-react";
import { useEffect, useId, useState } from "react";
import { encode } from "uqr";
import type { AwayState } from "../../protocol/methods.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { Popover } from "../kit/overlays.ts";
import { useWrite } from "../settings/use-write.ts";
import { useServer } from "../transport/server.ts";
import { messages } from "./messages.ts";
import styles from "./phone-access.module.css";
import { useAway } from "./use-away.ts";

/** The phone button; `side` is where its tooltip and its popover stand. */
export function PhoneButton({ side }: { side: "top" | "inline-end" }) {
	const away = useAway();
	const isOn = away?.access !== undefined;
	const label = isOn ? messages.phoneOn : messages.connectPhone;
	return (
		<Popover.Root>
			<Tooltip.Root>
				<Tooltip.Trigger
					render={
						<Popover.Trigger
							render={
								<IconButton
									aria-label={label}
									className={isOn ? styles.on : undefined}
									data-phone-access={isOn ? "on" : "off"}
									density="compact"
								>
									<SmartphoneIcon />
								</IconButton>
							}
						/>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner side={side}>
						<Tooltip.Popup>{label}</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
			<Popover.Portal>
				<Popover.Positioner align="end" side={side} sideOffset={4}>
					<Popover.Popup className={styles.popup}>
						<Popover.Title>{label}</Popover.Title>
						{away === undefined ? null : isOn ? <On away={away} /> : <Off away={away} />}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function Off({ away }: { away: AwayState }) {
	const server = useServer();
	const id = useId();
	const [battery, setBattery] = useState(false);
	const turnOn = useWrite<void>(() => server.call("phone.allow", { battery }));
	const sleeps = away.onBattery && !away.settings.onBattery;
	return (
		<>
			<Popover.Description>
				{messages.fullAccess}
				{sleeps ? ` ${messages.batterySleeps}` : null}
			</Popover.Description>
			{sleeps ? (
				<label className={styles.battery} htmlFor={id}>
					<Checkbox.Root checked={battery} id={id} onCheckedChange={setBattery}>
						<Checkbox.Indicator />
					</Checkbox.Root>
					{messages.batteryOnce}
				</label>
			) : null}
			<ErrorLine text={turnOn.refused} />
			<div className={styles.buttons}>
				<Button onClick={() => void turnOn.write()} pending={turnOn.asked !== undefined}>
					{messages.turnOn}
				</Button>
			</div>
		</>
	);
}

function On({ away }: { away: AwayState }) {
	const server = useServer();
	const { access, phones } = away;
	// The phones there were as the person asked for one more: the code goes once it is in.
	const [addingTo, setAddingTo] = useState<number>();
	const isAdding = phones.length === 0 || addingTo === phones.length;
	const turnOff = useWrite<void>(() => server.call("phone.end", null));
	const [, setMinute] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => setMinute((minute) => minute + 1), 30_000);
		return () => clearInterval(timer);
	}, []);
	const connected = phones.filter((phone) => phone.connected).map((phone) => phone.name);
	const sleeps = away.onBattery && !away.settings.onBattery && !access?.battery;
	return (
		<>
			<Popover.Description>
				{connected.length > 0
					? messages.connected(connected)
					: access?.until === undefined
						? messages.whileWorking
						: messages.endsIn(access.until)}
				{sleeps ? ` ${messages.batterySleeps}` : null}
			</Popover.Description>
			{isAdding ? <Code /> : null}
			<ErrorLine text={turnOff.refused} />
			<div className={styles.buttons}>
				{isAdding ? null : (
					<Button hierarchy="secondary" onClick={() => setAddingTo(phones.length)}>
						{messages.addPhone}
					</Button>
				)}
				<Button hierarchy="secondary" onClick={() => void turnOff.write()} pending={turnOff.asked !== undefined}>
					{messages.turnOff}
				</Button>
			</div>
		</>
	);
}

/** The code that pairs one phone, a new one once its time is up. */
function Code() {
	const server = useServer();
	const [pairing, setPairing] = useState<{ link: string; until: number }>();
	const [refused, setRefused] = useState<string>();
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let gone = false;
		const ask = () =>
			server.call("phone.pair", null).then(
				(pairing) => {
					if (gone) return;
					setPairing(pairing);
					timer = setTimeout(ask, pairing.until - Date.now());
				},
				(error: Error) => (gone ? undefined : setRefused(error.message)),
			);
		void ask();
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	}, [server]);
	if (pairing === undefined) return <ErrorLine text={refused} />;
	const { data, size } = encode(pairing.link, { border: 3 });
	const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
	return (
		<>
			<svg
				aria-label={messages.code}
				className={styles.code}
				data-link={pairing.link}
				role="img"
				shapeRendering="crispEdges"
				viewBox={`0 0 ${size} ${size}`}
			>
				<path d={path} />
			</svg>
			<Popover.Description>{messages.scan(pairing.until)}</Popover.Description>
		</>
	);
}
