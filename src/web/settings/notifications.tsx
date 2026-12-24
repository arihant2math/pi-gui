// The Notifications section of the settings modal: whether a run that ends pings, this device's own, saved at once.

import { NotificationsIcon } from "@earendil-works/elanor-icons-react/notifications";
import { pingOn } from "../kit/ping.ts";
import { useStored } from "../kit/stored.ts";
import { messages } from "./messages.ts";
import { RowList, SwitchRow } from "./rows.tsx";
import { defineSettingsSection } from "./sections.ts";

function Notifications() {
	const [on, setOn] = useStored(pingOn);
	return (
		<RowList>
			<SwitchRow checked={on} description={messages.pingMeans} label={messages.ping} onChange={setOn} />
		</RowList>
	);
}

defineSettingsSection({
	id: "notifications",
	title: messages.notifications,
	icon: NotificationsIcon,
	component: Notifications,
});
