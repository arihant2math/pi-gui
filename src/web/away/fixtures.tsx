// The fixtures of a Mac left alone: the phone button before phone access is on, with a code to scan and with a phone
// connected, and the settings.

import type { AwayState } from "../../protocol/methods.ts";
import type { Answers } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { SettingsModal } from "../settings/settings-modal.tsx";
import { PhoneButton } from "./phone-access.tsx";

const HOUR = 3_600_000;
const OFF: AwayState = {
	settings: { whileWorking: true, onBattery: false, display: false, workHours: 4, phoneHours: 2 },
	awake: false,
	onBattery: false,
	access: undefined,
	phones: [],
};
const PHONES = [
	{ id: "a", name: "Ada's iPhone", connected: true },
	{ id: "b", name: "iPad", connected: false },
];

const answers = (state: AwayState): Answers => ({
	"away.state": () => state,
	"away.set": () => null,
	"phone.pair": () => ({ link: `pigui://pair?mac=${"5e".repeat(32)}&secret=x&name=Ada`, until: Date.now() + 600_000 }),
});

function button(id: string, state: AwayState) {
	defineFixture({
		id: `away/${id}`,
		render: () => (
			<FixtureWorld answers={answers(state)}>
				<div style={{ position: "absolute", insetBlockEnd: 16, insetInlineStart: 16 }}>
					<PhoneButton side="top" />
				</div>
			</FixtureWorld>
		),
	});
}

button("phone access off", { ...OFF, onBattery: true });
button("pairing", { ...OFF, awake: true, access: { until: Date.now() + 1.87 * HOUR, battery: false } });
button("phone connected", { ...OFF, awake: true, access: { until: undefined, battery: false }, phones: PHONES });

defineFixture({
	id: "away/settings",
	render: () => (
		<FixtureWorld
			answers={answers({ ...OFF, awake: true, access: { until: undefined, battery: false }, phones: PHONES })}
			href="/?settings=away"
		>
			<SettingsModal />
		</FixtureWorld>
	),
});
