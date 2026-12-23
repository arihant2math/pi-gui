// Turning system notifications on and off: the page shows one when a run ends or a question opens while its window is
// out of sight (app/attention.ts). Turning them on is where the browser is asked for its permission, on a press.

import { NotificationsIcon } from "@earendil-works/elanor-icons-react/notifications";
import { NotificationsOffIcon } from "@earendil-works/elanor-icons-react/notifications-off";
import { hasHost } from "../app/host-bridge.ts";
import { defineCommand, useCommand } from "../commands/commands.ts";
import { allowNotifications, notificationPermission, notificationsOn, useCanNotify } from "../kit/notification.ts";
import { definePageBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";

const TurnOn = defineCommand({ id: "notifications-on", title: messages.notificationsOn, icon: NotificationsIcon });
const TurnOff = defineCommand({
	id: "notifications-off",
	title: messages.notificationsOff,
	icon: NotificationsOffIcon,
});

/** Turns notifications on, asking the browser where it hasn't been asked; says so where the browser blocks them. */
export async function turnOnNotifications(): Promise<void> {
	if (notificationPermission() === "denied") {
		throw new Error(hasHost ? messages.notificationsOffForApp : messages.notificationsBlocked);
	}
	await allowNotifications();
}

function NotificationCommands() {
	const on = useCanNotify();
	useCommand(TurnOn, on || notificationPermission() === "unsupported" ? undefined : turnOnNotifications);
	useCommand(TurnOff, on ? () => notificationsOn.write(false) : undefined);
	return null;
}

definePageBuiltin({ view: NotificationCommands });
